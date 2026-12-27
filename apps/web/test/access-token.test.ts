import { afterEach, describe, expect, test } from "bun:test";
import { AccessTokenStore, REFRESH_BEFORE_EXPIRY_MS, REFRESH_LOCK_NAME } from "#src/lib/api/access-token.ts";
import { accessTokens, request } from "#src/lib/api/client.ts";

function defer<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const issued = (n: number, expiresAtMs = 900_000) => ({
  accessToken: `at-${n}`,
  accessTokenExpiresAt: new Date(expiresAtMs).toISOString(),
});

function fakeTimers() {
  const timers: { fn: () => void; ms: number; id: number }[] = [];
  let id = 0;
  const remove = (h: unknown) => {
    const i = timers.findIndex((t) => t.id === h);
    if (i >= 0) timers.splice(i, 1);
  };
  return {
    timers,
    setTimer: (fn: () => void, ms: number) => {
      const own = ++id;
      const fire = () => {
        remove(own);
        fn();
      };
      timers.push({ fn: fire, ms, id: own });
      return own;
    },
    clearTimer: remove,
  };
}

function fakeLocks() {
  let chain: Promise<unknown> = Promise.resolve();
  const names: string[] = [];
  return {
    names,
    request: ((name: string, cb: () => Promise<unknown>) => {
      names.push(name);
      const run = chain.then(cb);
      chain = run.catch(() => {});
      return run;
    }) as unknown as LockManager["request"],
  };
}

describe("AccessTokenStore", () => {
  test("the first request restores the session instead of going out anonymous", async () => {
    let calls = 0;
    const store = new AccessTokenStore({
      refresh: async () => {
        calls++;
        return issued(1);
      },
      now: () => 0,
      ...fakeTimers(),
    });
    expect(await store.ready()).toBe("at-1");
    store.clear();
    expect(await store.ready()).toBeNull();
    expect(calls).toBe(1);
  });

  test("concurrent refreshes in one tab share a single call", async () => {
    let calls = 0;
    const gate = defer<ReturnType<typeof issued> | null>();
    const store = new AccessTokenStore({
      refresh: () => {
        calls++;
        return gate.promise;
      },
      now: () => 0,
      ...fakeTimers(),
    });
    const a = store.refresh();
    const b = store.refresh();
    const ready = store.ready();
    gate.resolve(issued(1));
    expect(await a).toEqual(issued(1));
    expect(await b).toEqual(issued(1));
    expect(await ready).toBe("at-1");
    expect(calls).toBe(1);
    expect(store.current).toBe("at-1");
  });

  test("tabs take turns through the Web Lock, so no tab sends a cookie that was just rotated", async () => {
    const locks = fakeLocks();
    let cookie = 0;
    const seen: number[] = [];
    let running = 0;
    let maxRunning = 0;
    const refresh = async () => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      seen.push(cookie);
      await Promise.resolve();
      cookie++;
      running--;
      return issued(cookie);
    };
    const tab = () => new AccessTokenStore({ refresh, locks, now: () => 0, ...fakeTimers() });
    const [t1, t2, t3] = [tab(), tab(), tab()];
    await Promise.all([t1.refresh(), t2.refresh(), t3.refresh()]);
    expect(locks.names).toEqual([REFRESH_LOCK_NAME, REFRESH_LOCK_NAME, REFRESH_LOCK_NAME]);
    expect(maxRunning).toBe(1);
    expect(seen).toEqual([0, 1, 2]);
  });

  test("without navigator.locks it still refreshes (only in-tab sharing)", async () => {
    let calls = 0;
    const store = new AccessTokenStore({
      refresh: async () => issued(++calls),
      locks: undefined,
      now: () => 0,
      ...fakeTimers(),
    });
    await Promise.all([store.refresh(), store.refresh()]);
    expect(calls).toBe(1);
    expect(store.current).toBe("at-1");
  });

  test("refreshes shortly before expiry; a failed refresh forgets the token", async () => {
    const t = fakeTimers();
    let next: ReturnType<typeof issued> | null = issued(2, 1_800_000);
    const store = new AccessTokenStore({ refresh: async () => next, now: () => 0, ...t });
    store.set(issued(1, 900_000));
    expect(t.timers).toHaveLength(1);
    expect(t.timers[0]?.ms).toBe(900_000 - REFRESH_BEFORE_EXPIRY_MS);
    t.timers[0]?.fn();
    expect(await store.ready()).toBe("at-2");
    expect(t.timers.at(-1)?.ms).toBe(1_800_000 - REFRESH_BEFORE_EXPIRY_MS);
    next = null;
    t.timers.at(-1)?.fn();
    expect(await store.ready()).toBeNull();
    expect(t.timers).toHaveLength(0);
  });

  test("errors in the refresh call count as no session", async () => {
    const store = new AccessTokenStore({
      refresh: async () => {
        throw new Error("network");
      },
      now: () => 0,
      ...fakeTimers(),
    });
    expect(await store.refresh()).toBeNull();
    expect(store.current).toBeNull();
  });
});

describe("request", () => {
  const realFetch = globalThis.fetch;
  afterEach(() => {
    globalThis.fetch = realFetch;
    accessTokens.clear();
  });

  type Call = { url: string; init: RequestInit };
  function stubFetch(answer: (c: Call, i: number) => Response) {
    const calls: Call[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit) => {
      const c = { url: String(url), init };
      calls.push(c);
      return answer(c, calls.length - 1);
    }) as typeof fetch;
    return calls;
  }
  const json = (status: number, body: unknown) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const authHeader = (c: Call | undefined) => (c?.init.headers as Record<string, string>)?.Authorization;
  const user = { userId: "u" };
  const authResult = (n: number) => ({ ...issued(n, Date.now() + 900_000), user });

  test("sends Bearer from memory, omits cookies; on 401 refreshes once (with cookie) and retries", async () => {
    accessTokens.set(authResult(1));
    const calls = stubFetch((c, i) => {
      if (c.url.endsWith("/v1/auth/refresh")) return json(200, authResult(2));
      return i === 0 ? json(401, { error: { code: "token_expired", message: "x" } }) : json(200, { ok: 1 });
    });
    expect(await request<{ ok: number }>("GET", "/me")).toEqual({ ok: 1 });
    expect(calls.map((c) => c.url.replace(/^.*\/v1/, ""))).toEqual(["/me", "/auth/refresh", "/me"]);
    expect(authHeader(calls[0])).toBe("Bearer at-1");
    expect(calls[0]?.init.credentials).toBe("omit");
    expect(calls[1]?.init.credentials).toBe("include");
    expect(authHeader(calls[2])).toBe("Bearer at-2");
  });

  test("retries only once: a second 401 is an ApiError", async () => {
    accessTokens.set(authResult(1));
    const calls = stubFetch((c) =>
      c.url.endsWith("/v1/auth/refresh")
        ? json(200, authResult(2))
        : json(401, { error: { code: "unauthenticated", message: "Bạn cần đăng nhập." } }),
    );
    await expect(request("GET", "/me")).rejects.toMatchObject({ status: 401, code: "unauthenticated" });
    expect(calls.filter((c) => c.url.endsWith("/v1/auth/refresh"))).toHaveLength(1);
    expect(calls.filter((c) => c.url.endsWith("/v1/me"))).toHaveLength(2);
  });

  test("parallel 401s share one refresh", async () => {
    accessTokens.set(authResult(1));
    const calls = stubFetch((c) => {
      if (c.url.endsWith("/v1/auth/refresh")) return json(200, authResult(2));
      return authHeader(c) === "Bearer at-2" ? json(200, { ok: 1 }) : json(401, { error: { code: "x" } });
    });
    await Promise.all([request("GET", "/me"), request("GET", "/me/spaces"), request("GET", "/me/settings")]);
    expect(calls.filter((c) => c.url.endsWith("/v1/auth/refresh"))).toHaveLength(1);
  });
});
