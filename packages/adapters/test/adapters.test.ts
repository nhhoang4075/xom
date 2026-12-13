import { describe, expect, test } from "bun:test";
import {
  accessTokenSignerFromEnv,
  appEnv,
  assertSafeKey,
  BullMqJobQueue,
  ConsoleMailer,
  createAdapters,
  createEventBus,
  createHumanCheck,
  createIdentityProvider,
  createJobQueue,
  createMailer,
  createMedia,
  createObjectStore,
  createRateLimiter,
  DiskObjectStore,
  EddsaTokenSigner,
  FakeClock,
  FakeHumanCheck,
  FakeIdentityProvider,
  FakeMediaProvider,
  GoogleIdentityProvider,
  generateAccessTokenKey,
  HttpCollabGateway,
  LiveKitMediaProvider,
  MemoryEventBus,
  MemoryJobQueue,
  MemoryRateLimiter,
  needsSignedGet,
  RedisEventBus,
  RedisRateLimiter,
  ResendMailer,
  randomIds,
  requireSecret,
  TurnstileHumanCheck,
  UnreachableCollabGateway,
  wallClock,
} from "#src/index.ts";
import { testClockContract } from "./clock-contract.ts";
import { focusEnded, testEventBusContract } from "./event-bus-contract.ts";
import { testIdGeneratorContract } from "./id-generator-contract.ts";
import { testIdentityProviderContract } from "./identity-contract.ts";
import { testJobQueueContract } from "./job-queue-contract.ts";
import { testMailerContract } from "./mailer-contract.ts";
import { testMediaContract } from "./media-contract.ts";
import { testObjectStoreContract } from "./object-store-contract.ts";
import { testRateLimiterContract } from "./rate-limiter-contract.ts";
import { bullMqInspector, TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";
import { testTokenSignerContract } from "./token-signer-contract.ts";

const decode = (part: string) => JSON.parse(Buffer.from(part, "base64url").toString("utf8"));

describe("EddsaTokenSigner", () => {
  test("JWT EdDSA with kid, iss/aud/iat/exp; round trip, tamper, audience and expiry", async () => {
    const clock = new FakeClock();
    const signer = EddsaTokenSigner.ephemeral(clock);
    const t = await signer.sign({ sub: "u1" }, { audience: "xom", ttlSeconds: 900 });
    const [h = "", p = "", s = ""] = t.split(".");
    const header = decode(h);
    const claims = decode(p);
    const [jwk] = await signer.publicKeys();
    expect(header).toEqual({ alg: "EdDSA", typ: "JWT", kid: jwk?.kid });
    const iat = Math.floor(clock.now().getTime() / 1000);
    expect(claims).toEqual({ sub: "u1", iss: "https://api.xom.app", aud: "xom", iat, exp: iat + 900 });

    expect(await signer.verify(t, "xom")).toEqual({ ok: true, claims });
    expect(await signer.verify(`${h}.${p}x.${s}`, "xom")).toEqual({ ok: false, reason: "invalid" });
    expect(await signer.verify("garbage", "xom")).toEqual({ ok: false, reason: "invalid" });
    expect(await signer.verify(t, "xom:cursor")).toEqual({ ok: false, reason: "invalid" });
    expect(await EddsaTokenSigner.ephemeral(clock).verify(t, "xom")).toEqual({
      ok: false,
      reason: "invalid",
    });
    const none = `${Buffer.from(JSON.stringify({ alg: "none", kid: jwk?.kid })).toString("base64url")}.${p}.`;
    expect(await signer.verify(none, "xom")).toEqual({ ok: false, reason: "invalid" });
    clock.advance(901_000);
    expect(await signer.verify(t, "xom")).toEqual({ ok: false, reason: "expired" });
  });

  test("several keys: signs with the current kid, verifies and publishes all (rotation)", async () => {
    const clock = new FakeClock();
    const oldKey = await generateAccessTokenKey("k1");
    const newKey = await generateAccessTokenKey("k2");
    const before = new EddsaTokenSigner([oldKey], "k1", clock);
    const t1 = await before.sign({ sub: "u" }, { audience: "xom", ttlSeconds: 60 });
    const after = new EddsaTokenSigner([oldKey, newKey], "k2", clock);
    const t2 = await after.sign({ sub: "u" }, { audience: "xom", ttlSeconds: 60 });
    expect(decode(t2.split(".")[0] ?? "").kid).toBe("k2");
    expect((await after.verify(t1, "xom")).ok).toBe(true);
    expect((await after.verify(t2, "xom")).ok).toBe(true);
    const keys = await after.publicKeys();
    expect(keys.map((k) => k.kid)).toEqual(["k1", "k2"]);
    for (const k of keys) {
      expect(k).toMatchObject({ kty: "OKP", crv: "Ed25519", alg: "EdDSA", use: "sig" });
      expect("d" in k).toBe(false);
    }
  });

  test("ACCESS_TOKEN_KEYS from env: ephemeral in dev/test, required and validated in production", async () => {
    const k1 = await generateAccessTokenKey("k1");
    const base = {
      MAILER: "console",
      IDENTITY: "fake",
      OBJECT_STORE: "disk",
      OBJECT_STORE_SECRET: "s".repeat(32),
    };
    expect(createAdapters({ ...base, APP_ENV: "test" }).signer).toBeInstanceOf(EddsaTokenSigner);
    const prod = {
      APP_ENV: "production",
      MAILER: "resend",
      RESEND_API_KEY: "k",
      MAIL_FROM: "a@b.c",
      IDENTITY: "google",
      GOOGLE_CLIENT_ID: "a",
      GOOGLE_CLIENT_SECRET: "b",
      GOOGLE_REDIRECT_URI: "http://x/cb",
      RATE_LIMITER: "redis",
      REDIS_URL: "redis://127.0.0.1:6379",
      OBJECT_STORE: "disk",
      OBJECT_STORE_SECRET: "s".repeat(32),
    };
    expect(() => accessTokenSignerFromEnv(prod, wallClock)).toThrow("ACCESS_TOKEN_KEYS is required");
    const keys = JSON.stringify([k1]);
    const signer = accessTokenSignerFromEnv(
      {
        ...prod,
        ACCESS_TOKEN_KEYS: keys,
        ACCESS_TOKEN_CURRENT_KID: "k1",
      },
      wallClock,
    );
    expect((await signer.publicKeys())[0]?.kid).toBe("k1");
    expect(() => accessTokenSignerFromEnv({ ...prod, ACCESS_TOKEN_KEYS: keys }, wallClock)).toThrow(
      "ACCESS_TOKEN_CURRENT_KID",
    );
    expect(() =>
      accessTokenSignerFromEnv(
        { ...prod, ACCESS_TOKEN_KEYS: keys, ACCESS_TOKEN_CURRENT_KID: "nope" },
        wallClock,
      ),
    ).toThrow("not in ACCESS_TOKEN_KEYS");
    expect(() =>
      accessTokenSignerFromEnv(
        { ...prod, ACCESS_TOKEN_KEYS: "not json", ACCESS_TOKEN_CURRENT_KID: "k1" },
        wallClock,
      ),
    ).toThrow("JSON array");
    expect(() =>
      accessTokenSignerFromEnv(
        {
          ...prod,
          ACCESS_TOKEN_KEYS: JSON.stringify([{ ...k1, crv: "P-256" }]),
          ACCESS_TOKEN_CURRENT_KID: "k1",
        },
        wallClock,
      ),
    ).toThrow("Ed25519 private JWK");
    expect(() =>
      accessTokenSignerFromEnv(
        {
          ...prod,
          ACCESS_TOKEN_KEYS: JSON.stringify([k1, k1]),
          ACCESS_TOKEN_CURRENT_KID: "k1",
        },
        wallClock,
      ),
    ).toThrow("duplicate kid");
  });
});

describe("ids", () => {
  test("token is url safe and unique, uuid is v7", () => {
    const a = randomIds.token();
    expect(a).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(randomIds.token()).not.toBe(a);
    expect(randomIds.uuid()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7/);
  });
});

describe("mailers", () => {
  const mail = { to: "an@ex.vn", url: "https://xom.app/x?t=1", expiresAt: new Date(Date.now() + 900_000) };

  test("ConsoleMailer logs and records", async () => {
    const lines: string[] = [];
    const m = new ConsoleMailer((l) => lines.push(l));
    await m.sendMagicLink(mail);
    expect(lines[0]).toContain(mail.url);
    expect(m.sent).toHaveLength(1);
  });

  test("ResendMailer POSTs JSON over HTTPS with bearer key", async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      seen = { url, init };
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    await new ResendMailer({ apiKey: "re_1", from: "Xóm <a@xom.app>", fetch: fakeFetch }).sendMagicLink(mail);
    expect(seen?.url).toBe("https://api.resend.com/emails");
    const headers = new Headers(seen?.init.headers);
    expect(headers.get("authorization")).toBe("Bearer re_1");
    expect(JSON.parse(seen?.init.body as string).to).toEqual(["an@ex.vn"]);
  });

  test("magic link email has a button to the link and escapes it", async () => {
    let body: { html: string; text: string } | undefined;
    const fakeFetch = (async (_url: string, init: RequestInit) => {
      body = JSON.parse(init.body as string);
      return new Response("{}", { status: 200 });
    }) as unknown as typeof fetch;
    const tricky = { ...mail, url: 'https://xom.app/auth/verify?token=a&b="x"' };
    await new ResendMailer({ apiKey: "k", from: "f", fetch: fakeFetch }).sendMagicLink(tricky);
    expect(body?.html).toContain('href="https://xom.app/auth/verify?token=a&amp;b=&quot;x&quot;"');
    expect(body?.html).toContain("Đăng nhập vào Xóm");
    expect(body?.html).toContain('src="https://xom.app/mail/logo.png"');
    expect(body?.text).toContain(tricky.url);
  });

  test("ResendMailer throws on non-2xx", async () => {
    const f = (async () => new Response("no", { status: 422 })) as unknown as typeof fetch;
    expect(new ResendMailer({ apiKey: "k", from: "f", fetch: f }).sendMagicLink(mail)).rejects.toThrow("422");
  });

  test("createMailer boot rules", () => {
    expect(() => createMailer({ MAILER: "resend", APP_ENV: "production" })).toThrow("RESEND_API_KEY");
    expect(() => createMailer({ MAILER: "smtp", APP_ENV: "dev" })).toThrow("Unknown MAILER");
    expect(() => createMailer({ APP_ENV: "dev" })).toThrow("MAILER is required");
    expect(() => createMailer({ MAILER: "console" })).toThrow("only allowed when APP_ENV");
    expect(() => createMailer({ MAILER: "console", APP_ENV: "production" })).toThrow("only allowed");
    expect(createMailer({ MAILER: "console", APP_ENV: "dev" })).toBeInstanceOf(ConsoleMailer);
    expect(createMailer({ MAILER: "console", APP_ENV: "test" })).toBeInstanceOf(ConsoleMailer);
    expect(createMailer({ MAILER: "resend", RESEND_API_KEY: "k", MAIL_FROM: "a@b.c" })).toBeInstanceOf(
      ResendMailer,
    );
  });
});

describe("identity", () => {
  test("Google authUrl carries client, redirect and state", () => {
    const g = new GoogleIdentityProvider({ clientId: "cid", clientSecret: "s", redirectUri: "http://a/cb" });
    const u = new URL(g.authUrl("st"));
    expect(u.origin + u.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(u.searchParams.get("state")).toBe("st");
    expect(u.searchParams.get("client_id")).toBe("cid");
  });

  test("Google exchange: token endpoint then userinfo", async () => {
    const calls: string[] = [];
    const f = (async (url: string) => {
      calls.push(url);
      if (url.includes("oauth2.googleapis.com"))
        return new Response(JSON.stringify({ access_token: "at" }), { status: 200 });
      return new Response(
        JSON.stringify({ sub: "g1", email: "an@gmail.com", email_verified: true, name: "An" }),
        { status: 200 },
      );
    }) as unknown as typeof fetch;
    const g = new GoogleIdentityProvider({ clientId: "c", clientSecret: "s", redirectUri: "r", fetch: f });
    const p = await g.exchange("code");
    expect(p).toMatchObject({ subject: "g1", email: "an@gmail.com", emailVerified: true });
    expect(calls).toHaveLength(2);
  });

  test("FakeIdentityProvider treats the code as an email", async () => {
    const p = await new FakeIdentityProvider().exchange("bao@ex.vn");
    expect(p).toMatchObject({ email: "bao@ex.vn", emailVerified: true });
  });

  test("createIdentityProvider boot rules", () => {
    expect(() => createIdentityProvider({ APP_ENV: "dev" })).toThrow("IDENTITY is required");
    expect(() => createIdentityProvider({ IDENTITY: "google", APP_ENV: "production" })).toThrow(
      "GOOGLE_CLIENT_ID",
    );
    expect(() => createIdentityProvider({ IDENTITY: "fake" })).toThrow("only allowed when APP_ENV");
    expect(() => createIdentityProvider({ IDENTITY: "fake", APP_ENV: "production" })).toThrow("only allowed");
    expect(createIdentityProvider({ IDENTITY: "fake", APP_ENV: "test" })).toBeInstanceOf(
      FakeIdentityProvider,
    );
    expect(() => createIdentityProvider({ IDENTITY: "x", APP_ENV: "dev" })).toThrow("Unknown IDENTITY");
  });

  test("appEnv fails closed", () => {
    expect(appEnv({})).toBe("production");
    expect(appEnv({ APP_ENV: "" })).toBe("production");
    expect(appEnv({ APP_ENV: "dev" })).toBe("dev");
    expect(() => appEnv({ APP_ENV: "staging" })).toThrow("Unknown APP_ENV");
  });

  test("createAdapters builds the local set; requireSecret is long in production", () => {
    const ok = {
      APP_ENV: "dev",
      MAILER: "console",
      IDENTITY: "fake",
      OBJECT_STORE: "disk",
      OBJECT_STORE_SECRET: "s".repeat(32),
    };
    expect(createAdapters(ok).mailer).toBeInstanceOf(ConsoleMailer);
    expect(createAdapters(ok).rateLimiter).toBeInstanceOf(MemoryRateLimiter);
    expect(createAdapters(ok).objectStore).toBeInstanceOf(DiskObjectStore);
    expect(createAdapters(ok).eventBus).toBeInstanceOf(MemoryEventBus);
    expect(createAdapters(ok).jobQueue).toBeInstanceOf(MemoryJobQueue);
    expect(createAdapters(ok).collab).toBeInstanceOf(UnreachableCollabGateway);
    expect(() => requireSecret({ APP_ENV: "dev" }, "REFRESH_TOKEN_SECRET")).toThrow("REFRESH_TOKEN_SECRET");
    expect(requireSecret({ APP_ENV: "dev", S: "x".repeat(16) }, "S")).toBe("x".repeat(16));
    expect(() => requireSecret({ APP_ENV: "production", S: "x".repeat(31) }, "S")).toThrow("at least 32");
    expect(requireSecret({ APP_ENV: "production", S: "x".repeat(32) }, "S")).toBe("x".repeat(32));
  });

  test("MemoryRateLimiter: tracks limits, formats RFC 9651 structured headers, and resets after window", async () => {
    const clock = new FakeClock();
    const limiter = new MemoryRateLimiter(clock);
    const req = {
      key: "user:123",
      policyName: "user",
      limit: 2,
      windowSeconds: 60,
    };

    const r1 = await limiter.consume(req);
    expect(r1.allowed).toBe(true);
    expect(r1.remaining).toBe(1);
    expect(r1.limit).toBe(2);
    expect(r1.policyHeader).toBe('"user";q=2;w=60');
    expect(r1.limitHeader).toMatch(/^"user";r=1;t=\d+$/);

    const r2 = await limiter.consume(req);
    expect(r2.allowed).toBe(true);
    expect(r2.remaining).toBe(0);

    const r3 = await limiter.consume(req);
    expect(r3.allowed).toBe(false);
    expect(r3.remaining).toBe(0);
    expect(r3.retryAfterMs).toBeGreaterThan(0);

    clock.advance(61_000);
    const r4 = await limiter.consume(req);
    expect(r4.allowed).toBe(true);
    expect(r4.remaining).toBe(1);
  });

  test("createRateLimiter boot rules: fails in staging and production without Redis", () => {
    expect(createRateLimiter({ APP_ENV: "dev" })).toBeInstanceOf(MemoryRateLimiter);
    expect(createRateLimiter({ APP_ENV: "test" })).toBeInstanceOf(MemoryRateLimiter);
    expect(() => createRateLimiter({ APP_ENV: "production" })).toThrow("RATE_LIMITER is required");
    expect(() => createRateLimiter({ APP_ENV: "production", RATE_LIMITER: "memory" })).toThrow(
      "only allowed when APP_ENV",
    );
    expect(() => createRateLimiter({ APP_ENV: "production", RATE_LIMITER: "redis" })).toThrow(
      "REDIS_URL is required",
    );
    expect(
      createRateLimiter({
        APP_ENV: "production",
        RATE_LIMITER: "redis",
        REDIS_URL: "redis://127.0.0.1:6379",
      }),
    ).toBeInstanceOf(RedisRateLimiter);
  });
});

describe("Port contract tests", () => {
  testClockContract("wallClock", () => wallClock);
  testClockContract("FakeClock", () => new FakeClock());

  testIdGeneratorContract("randomIds", () => randomIds);

  testMailerContract("ConsoleMailer", () => new ConsoleMailer());

  let lastResendSent: { to: string; url: string; expiresAt: Date } | undefined;
  const mockResendFetch = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(init.body as string);
    lastResendSent = { to: body.to[0], url: body.html, expiresAt: new Date() };
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;

  testMailerContract(
    "ResendMailer",
    () => new ResendMailer({ apiKey: "re_mock", from: "Xóm <a@xom.app>", fetch: mockResendFetch }),
    () => lastResendSent,
  );

  testIdentityProviderContract("FakeIdentityProvider", () => new FakeIdentityProvider(), "test@xom.app");

  const mockGoogleFetch = (async (url: string, init?: RequestInit) => {
    if (url.includes("oauth2.googleapis.com")) {
      const body = new URLSearchParams(init?.body as string);
      if (body.get("code") !== "valid-google-code") {
        return new Response("Invalid code", { status: 400 });
      }
      return new Response(JSON.stringify({ access_token: "mock-token" }), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        sub: "google-sub-contract-1",
        email: "user@gmail.com",
        email_verified: true,
        name: "Google User",
        picture: "https://photo.jpg",
      }),
      { status: 200 },
    );
  }) as unknown as typeof fetch;

  testIdentityProviderContract(
    "GoogleIdentityProvider",
    () =>
      new GoogleIdentityProvider({
        clientId: "cid",
        clientSecret: "csec",
        redirectUri: "https://xom.app/cb",
        fetch: mockGoogleFetch,
      }),
    "valid-google-code",
    { expectedSubject: "google-sub-contract-1" },
  );

  testRateLimiterContract(
    "MemoryRateLimiter",
    () => {
      const clock = new FakeClock();
      return { limiter: new MemoryRateLimiter(clock), advanceSeconds: (s) => clock.advance(s * 1000) };
    },
    `test-${Bun.randomUUIDv7()}`,
  );

  if (TEST_REDIS_URL) {
    const { redis, namespace } = useTestRedis((ns) => [`ratelimit:${ns}:*`]);
    testRateLimiterContract(
      "RedisRateLimiter",
      () => {
        const clock = new FakeClock();
        return {
          limiter: new RedisRateLimiter(redis, clock),
          advanceSeconds: (s) => clock.advance(s * 1000),
        };
      },
      namespace,
    );

    describe("RedisRateLimiter storage", () => {
      test("counts in ratelimit:{key}:{window} and the key expires at the end of its window", async () => {
        const clock = new FakeClock(new Date("2026-10-18T03:00:26.000Z"));
        const limiter = new RedisRateLimiter(redis, clock);
        const key = `${namespace}:storage:user:1`;
        await limiter.consume({ key, policyName: "user", limit: 120, windowSeconds: 60, cost: 3 });
        await limiter.consume({ key, policyName: "user", limit: 120, windowSeconds: 60 });
        const windowIndex = Math.floor(clock.now().getTime() / 60_000);
        const redisKey = `ratelimit:${key}:${windowIndex}`;
        expect(await redis.client.get(redisKey)).toBe("4");
        const ttl = await redis.client.pttl(redisKey);
        expect(ttl).toBeGreaterThan(30_000);
        expect(ttl).toBeLessThanOrEqual(35_000);
      });
    });
  }

  testEventBusContract("MemoryEventBus", () => new MemoryEventBus({ retryDelayMs: 20 }), {
    deadLetters: async (bus) => (bus as MemoryEventBus).deadLetters(),
    injectCorrupt: async (bus) =>
      void (bus as unknown as { log: { type: string; payload: string }[] }).log.push({
        type: "focus.ended",
        payload: "{not json",
      }),
  });

  if (TEST_REDIS_URL) {
    const { redis, namespace } = useTestRedis((ns) => [`${ns}:*`]);
    let streams = 0;
    const streamOf = new WeakMap<object, string>();
    testEventBusContract(
      "RedisEventBus",
      () => {
        const stream = `${namespace}:bus:${++streams}`;
        const bus = new RedisEventBus(redis, {
          stream,
          retryBaseMs: 20,
          retryCapMs: 100,
          blockMs: 50,
          onDeadLetter: () => {},
        });
        streamOf.set(bus, stream);
        return bus;
      },
      {
        deadLetters: async (bus) => {
          const entries = await redis.client.xrange(`${streamOf.get(bus)}:dead`, "-", "+");
          return entries.map(([, flat]) => {
            const o: Record<string, string> = {};
            for (let i = 0; i + 1 < flat.length; i += 2) o[flat[i] as string] = flat[i + 1] as string;
            return {
              type: o.type ?? "",
              payload: o.payload ?? "",
              deliveries: Number(o.deliveries),
              group: o.group ?? "",
            };
          });
        },
        injectCorrupt: async (bus) =>
          void (await redis.client.xadd(
            streamOf.get(bus) as string,
            "*",
            "type",
            "focus.ended",
            "payload",
            "{not json",
          )),
      },
    );
  }

  testJobQueueContract("MemoryJobQueue", () => {
    const queue = new MemoryJobQueue({ maxAttempts: 3 });
    return {
      queue,
      inspect: {
        settle: () => queue.drain(),
        failed: async (name) =>
          queue
            .failed()
            .filter((f) => f.queue === name)
            .map((f) => ({ queue: f.queue, id: f.id, attempts: f.attempts })),
      },
    };
  });

  if (TEST_REDIS_URL) {
    const { redis, namespace } = useTestRedis((ns) => [`${ns}:*`]);
    let n = 0;
    testJobQueueContract("BullMqJobQueue", () => {
      const prefix = `${namespace}:bull${++n}`;
      const queue = new BullMqJobQueue(redis, { maxAttempts: 3, backoffMs: 20, prefix });
      return { queue, inspect: bullMqInspector(redis, prefix) };
    });
  }

  const fakeClockForSigner = new FakeClock();
  testTokenSignerContract(
    "EddsaTokenSigner",
    () => EddsaTokenSigner.ephemeral(fakeClockForSigner),
    (sec) => fakeClockForSigner.advance(sec * 1000),
  );
});

describe("EventBus and JobQueue boot rules", () => {
  test("createEventBus: memory by default only in dev/test; staging/production must choose a real one", () => {
    expect(createEventBus({ APP_ENV: "dev" })).toBeInstanceOf(MemoryEventBus);
    expect(createEventBus({ APP_ENV: "test", EVENT_BUS: "memory" })).toBeInstanceOf(MemoryEventBus);
    expect(() => createEventBus({ APP_ENV: "production" })).toThrow("EVENT_BUS is required");
    expect(() => createEventBus({})).toThrow("EVENT_BUS is required");
    expect(() => createEventBus({ APP_ENV: "production", EVENT_BUS: "memory" })).toThrow(
      "only allowed when APP_ENV",
    );
    expect(() => createEventBus({ APP_ENV: "production", EVENT_BUS: "redis" })).toThrow(
      "REDIS_URL is required",
    );
    expect(
      createEventBus({ APP_ENV: "production", EVENT_BUS: "redis", REDIS_URL: "redis://127.0.0.1:6379" }),
    ).toBeInstanceOf(RedisEventBus);
    expect(() => createEventBus({ APP_ENV: "dev", EVENT_BUS: "redis" })).toThrow("REDIS_URL is required");
    expect(() => createEventBus({ APP_ENV: "dev", EVENT_BUS: "kafka" })).toThrow('Unknown EVENT_BUS "kafka"');
  });

  test("createJobQueue: memory by default only in dev/test; staging/production must choose a real one", () => {
    expect(createJobQueue({ APP_ENV: "dev" })).toBeInstanceOf(MemoryJobQueue);
    expect(createJobQueue({ APP_ENV: "test", JOB_QUEUE: "memory" })).toBeInstanceOf(MemoryJobQueue);
    expect(() => createJobQueue({ APP_ENV: "production" })).toThrow("JOB_QUEUE is required");
    expect(() => createJobQueue({ APP_ENV: "production", JOB_QUEUE: "memory" })).toThrow(
      "only allowed when APP_ENV",
    );
    expect(() => createJobQueue({ APP_ENV: "production", JOB_QUEUE: "bullmq" })).toThrow(
      "REDIS_URL is required",
    );
    expect(
      createJobQueue({ APP_ENV: "production", JOB_QUEUE: "bullmq", REDIS_URL: "redis://127.0.0.1:6379" }),
    ).toBeInstanceOf(BullMqJobQueue);
    expect(() => createJobQueue({ APP_ENV: "dev", JOB_QUEUE: "sidekiq" })).toThrow(
      'Unknown JOB_QUEUE "sidekiq"',
    );
  });
});

describe("MemoryJobQueue runs jobs immediately (spec/03 §4: JobQueue | BullMQ | runs now)", () => {
  test("delayMs is recorded but not waited for (10 minutes before an event => 600000 ms)", async () => {
    const queue = new MemoryJobQueue({ maxAttempts: 3 });
    const seen: unknown[] = [];
    const h = await queue.process("meetup-reminder", async (data) => void seen.push(data));
    await queue.enqueue("meetup-reminder", { meetupId: "m-2" }, { delayMs: 600_000 });
    await queue.enqueue("meetup-reminder", { meetupId: "m-3" });
    await queue.drain();
    expect(seen).toEqual([{ meetupId: "m-2" }, { meetupId: "m-3" }]);
    const jobs = queue.enqueued();
    expect(jobs.map((j) => j.delayMs)).toEqual([600_000, undefined]);
    expect(jobs.map((j) => j.data)).toEqual([{ meetupId: "m-2" }, { meetupId: "m-3" }]);
    await h.stop();
  });

  test("a duplicate jobId that is still waiting is not recorded", async () => {
    const queue = new MemoryJobQueue({ maxAttempts: 3 });
    await queue.enqueue("meetup-reminder", { meetupId: "m-4" }, { jobId: "remind:m-4" });
    await queue.enqueue("meetup-reminder", { meetupId: "m-4" }, { jobId: "remind:m-4" });
    await queue.enqueue("meetup-reminder", { meetupId: "m-5" }, { jobId: "remind:m-5" });
    expect(queue.enqueued().length).toBe(2);
  });
});

describe("MemoryEventBus options", () => {
  test("retryDelayMs: a failed event is not redelivered before the configured delay", async () => {
    const bus = new MemoryEventBus({ retryDelayMs: 80 });
    const times: number[] = [];
    const h = await bus.subscribe({ group: "worker", consumer: "worker-1" }, async () => {
      times.push(Date.now());
      if (times.length === 1) throw new Error("boom");
    });
    await bus.publish(focusEnded());
    await new Promise((r) => setTimeout(r, 40));
    expect(times.length).toBe(1);
    await new Promise((r) => setTimeout(r, 120));
    expect(times.length).toBe(2);
    expect((times[1] ?? 0) - (times[0] ?? 0)).toBeGreaterThanOrEqual(75);
    await h.stop();
  });
});

describe("objectStore", () => {
  test("createObjectStore boot rules", () => {
    expect(() => createObjectStore({ APP_ENV: "dev" }, wallClock)).toThrow("OBJECT_STORE is required");
    expect(() => createObjectStore({ OBJECT_STORE: "disk", APP_ENV: "production" }, wallClock)).toThrow(
      "only allowed when APP_ENV",
    );
    expect(() => createObjectStore({ OBJECT_STORE: "r2", APP_ENV: "dev" }, wallClock)).toThrow(
      "R2_ACCOUNT_ID",
    );
    expect(
      createObjectStore(
        { OBJECT_STORE: "disk", OBJECT_STORE_SECRET: "s".repeat(16), APP_ENV: "dev" },
        wallClock,
      ),
    ).toBeInstanceOf(DiskObjectStore);
  });

  const testDir = `.data/test-objects-${Date.now()}`;
  const diskStore = new DiskObjectStore({
    baseDir: testDir,
    apiOrigin: "http://localhost:3001",
    secret: "test-secret-123",
    clock: wallClock,
  });

  testObjectStoreContract(
    "DiskObjectStore",
    () => diskStore,
    (store, key, data, contentType) => {
      (store as DiskObjectStore).saveObject(key, data, contentType);
    },
  );

  describe("DiskObjectStore signed GET", () => {
    const key = "spaces/s1/files/f1.docx";
    const contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
    const contentDisposition = 'attachment; filename="report.docx"';

    function signedParams(url: string) {
      const parsed = new URL(url);
      return {
        path: parsed.pathname,
        expires: Number(parsed.searchParams.get("expires")),
        type: parsed.searchParams.get("type") ?? "",
        disposition: parsed.searchParams.get("disposition") ?? "",
        sig: parsed.searchParams.get("sig") ?? "",
      };
    }

    function makeStore(clock: FakeClock) {
      return new DiskObjectStore({
        baseDir: testDir,
        apiOrigin: "http://localhost:3001/",
        secret: "test-secret-123",
        clock,
      });
    }

    test("url carries the signed type and disposition and expires after ttlSeconds", async () => {
      const clock = new FakeClock();
      const store = makeStore(clock);
      const res = await store.presignGet(key, { contentType, contentDisposition, ttlSeconds: 300 });
      const params = signedParams(res.url);
      expect(res.url.startsWith(`http://localhost:3001/dev/objects/${key}?`)).toBe(true);
      expect(params.path).toBe(`/dev/objects/${key}`);
      expect(params.type).toBe(contentType);
      expect(params.disposition).toBe(contentDisposition);
      expect(res.expiresAt.getTime()).toBe(clock.now().getTime() + 300_000);
      expect(params.expires).toBe(res.expiresAt.getTime());
      expect(store.verifyGetSignature(key, params.type, params.disposition, params.expires, params.sig)).toBe(
        true,
      );
    });

    test("signature is rejected once expired", async () => {
      const clock = new FakeClock();
      const store = makeStore(clock);
      const params = signedParams(
        (await store.presignGet(key, { contentType, contentDisposition, ttlSeconds: 300 })).url,
      );
      clock.advance(300_000);
      expect(store.verifyGetSignature(key, params.type, params.disposition, params.expires, params.sig)).toBe(
        true,
      );
      clock.advance(1);
      expect(store.verifyGetSignature(key, params.type, params.disposition, params.expires, params.sig)).toBe(
        false,
      );
    });

    test("signature is rejected when any signed field changes", async () => {
      const clock = new FakeClock();
      const store = makeStore(clock);
      const p = signedParams(
        (await store.presignGet(key, { contentType, contentDisposition, ttlSeconds: 300 })).url,
      );
      expect(
        store.verifyGetSignature("spaces/s1/files/other.docx", p.type, p.disposition, p.expires, p.sig),
      ).toBe(false);
      expect(store.verifyGetSignature(key, "text/html", p.disposition, p.expires, p.sig)).toBe(false);
      expect(store.verifyGetSignature(key, p.type, "inline", p.expires, p.sig)).toBe(false);
      expect(store.verifyGetSignature(key, p.type, p.disposition, p.expires + 60_000, p.sig)).toBe(false);
      expect(store.verifyGetSignature(key, p.type, p.disposition, p.expires, "0".repeat(64))).toBe(false);
      expect(store.verifyGetSignature(key, p.type, p.disposition, Number.NaN, p.sig)).toBe(false);
      const otherSecret = new DiskObjectStore({
        baseDir: testDir,
        apiOrigin: "http://localhost:3001",
        secret: "another-secret",
        clock,
      });
      expect(otherSecret.verifyGetSignature(key, p.type, p.disposition, p.expires, p.sig)).toBe(false);
    });

    test("moving a colon between the signed type and disposition breaks the signature", async () => {
      const clock = new FakeClock();
      const store = makeStore(clock);
      const p = signedParams(
        (
          await store.presignGet(key, {
            contentType: "text/plain:inline",
            contentDisposition: "attachment",
            ttlSeconds: 300,
          })
        ).url,
      );
      expect(store.verifyGetSignature(key, "text/plain:inline", "attachment", p.expires, p.sig)).toBe(true);
      expect(store.verifyGetSignature(key, "text/plain", "inline:attachment", p.expires, p.sig)).toBe(false);
      expect(store.verifyGetSignature(`${key}:text/plain`, "inline", "attachment", p.expires, p.sig)).toBe(
        false,
      );
    });

    test("readHead rejects a non-positive maxBytes", async () => {
      expect(diskStore.readHead(key, 0)).rejects.toThrow("Invalid maxBytes");
    });

    test("needsSignedGet covers space files only", () => {
      expect(needsSignedGet("spaces/s1/files/f1.pdf")).toBe(true);
      expect(needsSignedGet("users/u1/photo/p1.webp")).toBe(false);
      expect(needsSignedGet("spaces/s1/photo/p1.webp")).toBe(false);
      expect(needsSignedGet("Spaces/s1/FILES/f1.pdf")).toBe(true);
    });

    test("keys with empty segments are rejected so they cannot alias a signed key", async () => {
      expect(() => assertSafeKey("spaces/s1//files/f1.pdf")).toThrow("Invalid object key");
      expect(() => assertSafeKey("spaces/s1/files/")).toThrow("Invalid object key");
      expect(await diskStore.readHead("spaces/s1//files/f1.pdf", 16)).toBeNull();
    });
  });
});

describe("media", () => {
  const options = {
    url: "wss://xom.livekit.test",
    apiKey: "test-key",
    apiSecret: "test-secret-0123456789abcdef0123456789",
  };
  const space = "space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f";
  const zone = "zone-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e70";

  testMediaContract("fake", () => new FakeMediaProvider());
  testMediaContract("livekit", () => new LiveKitMediaProvider(options));

  test("LiveKit token: identity, name, room, canPublish and 10 minute expiry", async () => {
    const media = new LiveKitMediaProvider(options);
    const before = Math.floor(Date.now() / 1000);
    const { url, token } = await media.signToken({
      mediaRoom: zone,
      identity: "user-1",
      name: "Thanh",
      canPublish: false,
      canPublishScreenShare: false,
      ttlSeconds: 600,
    });
    expect(url).toBe(options.url);
    const [h = "", p = ""] = token.split(".");
    expect(decode(h).alg).toBe("HS256");
    const claims = decode(p);
    expect(claims.iss).toBe("test-key");
    expect(claims.sub).toBe("user-1");
    expect(claims.name).toBe("Thanh");
    expect(claims.video.room).toBe(zone);
    expect(claims.video.roomJoin).toBe(true);
    expect(claims.video.canSubscribe).toBe(true);
    expect(claims.video.canPublish).toBe(false);
    expect(claims.video.canPublishData).toBe(false);
    expect(claims.video.canPublishSources).toBeUndefined();
    expect(claims.exp - claims.nbf).toBe(600);
    expect(claims.exp).toBeGreaterThanOrEqual(before + 600);
    expect(claims.exp).toBeLessThanOrEqual(before + 600 + 5);
  });

  test("LiveKit token: a space room publishes camera and microphone only, a zone room adds the screen", async () => {
    const media = new LiveKitMediaProvider(options);
    const sources = async (mediaRoom: string, canPublishScreenShare: boolean) => {
      const { token } = await media.signToken({
        mediaRoom,
        identity: "user-1",
        name: "Thanh",
        canPublish: true,
        canPublishScreenShare,
        ttlSeconds: 600,
      });
      return decode(token.split(".")[1] ?? "").video.canPublishSources;
    };
    expect(await sources("space-0192f5c4-7b1a-7c3e-9d2f-1a2b3c4d5e6f", false)).toEqual([
      "camera",
      "microphone",
    ]);
    expect(await sources(zone, true)).toEqual(["camera", "microphone", "screen_share", "screen_share_audio"]);
  });

  const removeWith = async (response: (url: string) => Response) => {
    const calls: { url: string; body: unknown }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: URL, init: { body: string }) => {
      calls.push({ url: String(input), body: JSON.parse(init.body) });
      return response(String(input));
    }) as unknown as typeof fetch;
    try {
      await new LiveKitMediaProvider(options).removeParticipant({
        mediaRoom: zone,
        identity: "user-1",
        revokeBeforeMs: 1_796_612_400_999,
      });
    } finally {
      globalThis.fetch = realFetch;
    }
    return calls;
  };

  test("removeParticipant calls the HTTP API with the revoke cutoff in unix seconds", async () => {
    const calls = await removeWith(() => Response.json({}));
    expect(calls).toEqual([
      {
        url: `${options.url.replace(/^ws/, "http")}/twirp/livekit.RoomService/RemoveParticipant`,
        body: { room: zone, identity: "user-1", revokeTokenTs: "1796612400" },
      },
    ]);
  });

  const twirpError = (status: number, code: string, msg: string) => () =>
    new Response(JSON.stringify({ code, msg }), { status, headers: { "content-type": "application/json" } });

  const removeThenList = (list: () => Response) => (url: string) =>
    url.endsWith("/RemoveParticipant") ? twirpError(404, "not_found", "server not found")() : list();

  test("removeParticipant is done when the media room is gone", async () => {
    await expect(
      removeWith(removeThenList(twirpError(404, "not_found", "requested room does not exist"))),
    ).resolves.toHaveLength(2);
  });

  test("removeParticipant is done when the room exists without that participant", async () => {
    await expect(
      removeWith(removeThenList(() => Response.json({ participants: [{ identity: "user-2" }] }))),
    ).resolves.toHaveLength(2);
  });

  test("removeParticipant keeps failing when a not-found answer hides a participant still in the room", async () => {
    await expect(
      removeWith(removeThenList(() => Response.json({ participants: [{ identity: "user-1" }] }))),
    ).rejects.toThrow("server not found");
  });

  test("removeParticipant keeps failing when the room cannot be checked", async () => {
    await expect(
      removeWith(removeThenList(twirpError(500, "internal", "server unavailable"))),
    ).rejects.toThrow("server unavailable");
  });

  test("removeParticipant rejects on a LiveKit server error", async () => {
    await expect(removeWith(twirpError(500, "internal", "server unavailable"))).rejects.toThrow(
      "server unavailable",
    );
  });

  test("removeParticipant rejects on an unrelated LiveKit error", async () => {
    await expect(removeWith(twirpError(403, "permission_denied", "no"))).rejects.toThrow("no");
  });

  test("LiveKit token with canPublish true grants publishing", async () => {
    const media = new LiveKitMediaProvider(options);
    const { token } = await media.signToken({
      mediaRoom: space,
      identity: "user-2",
      name: "Linh",
      canPublish: true,
      canPublishScreenShare: false,
      ttlSeconds: 600,
    });
    const claims = decode(token.split(".")[1] ?? "");
    expect(claims.video.room).toBe(space);
    expect(claims.video.canPublish).toBe(true);
  });

  test("LiveKit token is signed with the API secret (HS256)", async () => {
    const media = new LiveKitMediaProvider(options);
    const { token } = await media.signToken({
      mediaRoom: space,
      identity: "user-2",
      name: "Linh",
      canPublish: true,
      canPublishScreenShare: false,
      ttlSeconds: 600,
    });
    const [h = "", p = "", s = ""] = token.split(".");
    const expected = new Bun.CryptoHasher("sha256", options.apiSecret)
      .update(`${h}.${p}`)
      .digest("base64url");
    expect(s).toBe(expected);
  });

  test("the fake keeps what it was asked to sign and needs no network", async () => {
    const fake = new FakeMediaProvider();
    const a = await fake.signToken({
      mediaRoom: zone,
      identity: "u",
      name: "n",
      canPublish: false,
      canPublishScreenShare: false,
      ttlSeconds: 600,
    });
    const b = await fake.signToken({
      mediaRoom: zone,
      identity: "u",
      name: "n",
      canPublish: false,
      canPublishScreenShare: false,
      ttlSeconds: 600,
    });
    expect(a).toEqual(b);
    expect(fake.signed).toHaveLength(2);
  });

  test("createMedia boot rules", () => {
    expect(createMedia({ APP_ENV: "dev" })).toBeInstanceOf(FakeMediaProvider);
    expect(createMedia({ APP_ENV: "test" })).toBeInstanceOf(FakeMediaProvider);
    expect(() => createMedia({})).toThrow("required when APP_ENV is production");
    expect(() => createMedia({ APP_ENV: "production" })).toThrow("LIVEKIT_URL");
    expect(() => createMedia({ APP_ENV: "dev", LIVEKIT_URL: "wss://x.test" })).toThrow("LIVEKIT_API_KEY");
    expect(() => createMedia({ APP_ENV: "dev", LIVEKIT_URL: "wss://x.test", LIVEKIT_API_KEY: "k" })).toThrow(
      "LIVEKIT_API_SECRET",
    );
    expect(
      createMedia({ LIVEKIT_URL: "wss://x.test", LIVEKIT_API_KEY: "k", LIVEKIT_API_SECRET: "s" }),
    ).toBeInstanceOf(LiveKitMediaProvider);
  });
});

describe("HumanCheck", () => {
  const answering = (body: unknown, status = 200) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const fetchFn = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json(body, { status });
    }) as unknown as typeof fetch;
    return { calls, check: new TurnstileHumanCheck({ secretKey: "secret-key", fetch: fetchFn }) };
  };

  test("Turnstile posts the secret and token to siteverify and reads success", async () => {
    const { calls, check } = answering({ success: true });
    expect(await check.verify("widget-token")).toBe(true);
    expect(calls[0]?.url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(calls[0]?.init.method).toBe("POST");
    expect(Object.fromEntries(calls[0]?.init.body as URLSearchParams)).toEqual({
      secret: "secret-key",
      response: "widget-token",
    });
  });

  test("Turnstile refuses a failed, empty or oversized token", async () => {
    expect(await answering({ success: false }).check.verify("widget-token")).toBe(false);
    const { calls, check } = answering({ success: true });
    expect(await check.verify("")).toBe(false);
    expect(await check.verify("a".repeat(2049))).toBe(false);
    expect(calls).toHaveLength(0);
  });

  test("Turnstile throws when siteverify cannot answer", async () => {
    expect(answering({}, 500).check.verify("widget-token")).rejects.toThrow("500");
  });

  test("createHumanCheck boot rules", () => {
    expect(createHumanCheck({ APP_ENV: "dev" })).toBeInstanceOf(FakeHumanCheck);
    expect(createHumanCheck({ APP_ENV: "test" })).toBeInstanceOf(FakeHumanCheck);
    expect(() => createHumanCheck({})).toThrow("TURNSTILE_SECRET_KEY");
    expect(createHumanCheck({ TURNSTILE_SECRET_KEY: "s" })).toBeInstanceOf(TurnstileHumanCheck);
  });
});

describe("collab gateway", () => {
  test("the unreachable gateway always refuses, so callers fail closed", async () => {
    const gateway = new UnreachableCollabGateway();
    await expect(gateway.openUsers()).rejects.toThrow();
    await expect(gateway.copyBoardDocument()).rejects.toThrow();
    await expect(gateway.deleteBoardDocument()).rejects.toThrow();
  });
});

describe("HttpCollabGateway", () => {
  const SECRET = "gateway-secret-0123456789abcdef";
  const seen: { method: string; path: string; secret: string | null; body: string }[] = [];
  let mode: "ok" | "error" | "slow" = "ok";
  const server = Bun.serve({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url);
      seen.push({
        method: request.method,
        path: url.pathname,
        secret: request.headers.get("x-collab-internal-secret"),
        body: await request.text(),
      });
      if (mode === "error") return new Response("boom", { status: 500 });
      if (mode === "slow") await Bun.sleep(300);
      if (request.method === "GET") return Response.json({ connections: 3, userIds: ["u1", "u2"] });
      return new Response(null, { status: 204 });
    },
  });
  const gateway = new HttpCollabGateway(`http://localhost:${server.port}`, SECRET, 100);
  const S = "01920000-0000-7000-8000-000000000001";
  const A = "01920000-0000-7000-8000-000000000002";
  const B = "01920000-0000-7000-8000-000000000003";

  test("counts, copies and deletes with the secret in the header", async () => {
    mode = "ok";
    seen.length = 0;
    expect(await gateway.openUsers(S, A)).toEqual(["u1", "u2"]);
    await gateway.copyBoardDocument({ spaceId: S, fromBoardPageId: A, toBoardPageId: B });
    await gateway.deleteBoardDocument({ spaceId: S, boardPageId: A });
    expect(seen.map((r) => `${r.method} ${r.path}`)).toEqual([
      `GET /internal/board-docs/${S}/${A}/connections`,
      `POST /internal/board-docs/${S}/${A}/copy`,
      `DELETE /internal/board-docs/${S}/${A}`,
    ]);
    expect(seen.every((r) => r.secret === SECRET)).toBe(true);
    expect(JSON.parse(seen[1]?.body ?? "")).toEqual({ toBoardPageId: B });
  });

  test("a 500, a timeout and an unreachable server all throw without the secret in the message", async () => {
    mode = "error";
    const errors: string[] = [];
    const record = async (run: () => Promise<unknown>) => {
      try {
        await run();
      } catch (e) {
        errors.push(String(e));
      }
    };
    await record(() => gateway.openUsers(S, A));
    mode = "slow";
    await record(() => gateway.openUsers(S, A));
    const down = new HttpCollabGateway("http://localhost:1", SECRET, 100);
    await record(() => down.openUsers(S, A));
    expect(errors).toHaveLength(3);
    expect(errors.some((e) => e.includes(SECRET))).toBe(false);
    server.stop(true);
  });

  test("createAdapters uses it only when both variables are set", () => {
    const base = {
      APP_ENV: "dev",
      MAILER: "console",
      IDENTITY: "fake",
      OBJECT_STORE: "disk",
      OBJECT_STORE_SECRET: "s".repeat(32),
    };
    expect(createAdapters({ ...base, COLLAB_INTERNAL_URL: "http://collab:8080" }).collab).toBeInstanceOf(
      UnreachableCollabGateway,
    );
    expect(createAdapters({ ...base, COLLAB_INTERNAL_SECRET: SECRET }).collab).toBeInstanceOf(
      UnreachableCollabGateway,
    );
    expect(
      createAdapters({ ...base, COLLAB_INTERNAL_URL: "http://collab:8080", COLLAB_INTERNAL_SECRET: SECRET })
        .collab,
    ).toBeInstanceOf(HttpCollabGateway);
  });
});
