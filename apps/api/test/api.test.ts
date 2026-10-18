/** HTTP smoke test: real Nest app on Bun, real Postgres (database `${TEST_DB_NAME ?? "xom_api_test"}_http`). */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ConsoleMailer, FakeClock, FakeIdentityProvider, HmacTokenSigner, systemIds } from "@xom/adapters";
import { createDb, runMigrations } from "@xom/db";
import { DEFAULT_CONFIG, type Deps, verifyConnectionToken } from "@xom/services";
import { SQL } from "bun";
import { createApp } from "#src/app.ts";
import { type ApiConfig, loadConfig } from "#src/config.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_api_test"}_http`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const ORIGIN = "http://web.test";

let app: NestExpressApplication;
let base: string;
let deps: Deps;
let close: () => Promise<void>;
const mailer = new ConsoleMailer(() => {});

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const c = createDb(url);
  close = c.close;
  const clock = new FakeClock(new Date());
  deps = {
    db: c.db,
    clock: { now: () => new Date() },
    ids: systemIds,
    mailer,
    identity: new FakeIdentityProvider(),
    signer: new HmacTokenSigner("api-test-secret-0123456789abcdef", clock),
    config: { ...DEFAULT_CONFIG, webOrigin: ORIGIN, worldUrl: "ws://world.test/ws" },
  };
  // the signer's clock is fixed at start; tokens last far longer than this test
  const config: ApiConfig = {
    appEnv: "test",
    databaseUrl: url,
    port: 0,
    webOrigin: ORIGIN,
    worldUrl: "ws://world.test/ws",
    cookieSecure: false,
  };
  app = await createApp(config, deps);
  await app.listen(0);
  base = `${await app.getUrl()}`.replace("[::1]", "localhost").replace("0.0.0.0", "localhost");
});

afterAll(async () => {
  await app?.close();
  await close?.();
});

/** Tiny cookie jar around fetch. */
function client() {
  const jar = new Map<string, string>();
  return async (
    path: string,
    init: RequestInit & { json?: unknown; headers?: Record<string, string> } = {},
  ) => {
    const headers: Record<string, string> = {
      origin: ORIGIN,
      ...((init.headers ?? {}) as Record<string, string>),
    };
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    if (init.json !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(`${base}/v1${path}`, {
      ...init,
      headers,
      redirect: "manual",
      body: init.json !== undefined ? JSON.stringify(init.json) : (init.body ?? null),
    });
    for (const sc of res.headers.getSetCookie()) {
      const [pair = ""] = sc.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i);
      if (/Expires=Thu, 01 Jan 1970/.test(sc)) jar.delete(name);
      else jar.set(name, pair.slice(i + 1));
    }
    const text = await res.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text; // redirects have a plain-text body
    }
    return { status: res.status, headers: res.headers, body };
  };
}

async function login(email: string) {
  const http = client();
  const start = await http("/auth/email/start", {
    method: "POST",
    json: { email, humanCheckToken: "x" },
  });
  expect(start.status).toBe(202);
  const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
  const res = await http("/auth/email/verify", { method: "POST", json: { token } });
  expect(res.status).toBe(200);
  return { http, auth: res.body, token };
}

describe("api over HTTP", () => {
  test("login, me, space, invite, members, connection token, logout", async () => {
    const owner = await login("owner@ex.vn");
    expect(owner.auth.user.email).toBe("owner@ex.vn");

    // the magic link is single use
    const again = await owner.http("/auth/email/verify", { method: "POST", json: { token: owner.token } });
    expect(again.status).toBe(410);
    expect(again.body.error.code).toBe("gone");

    const me = await owner.http("/me");
    expect(me.status).toBe(200);
    expect(me.body.needsOnboarding).toBe(true);

    // Bearer access token works without the cookie
    const bearer = await fetch(`${base}/v1/me`, {
      headers: { authorization: `Bearer ${owner.auth.accessToken}` },
    });
    expect(bearer.status).toBe(200);

    const patched = await owner.http("/me", {
      method: "PATCH",
      json: { displayName: "Chủ Xóm", handle: "chu_xom" },
    });
    expect(patched.body).toMatchObject({ displayName: "Chủ Xóm", handle: "chu_xom" });

    const noKey = await owner.http("/spaces", {
      method: "POST",
      json: { name: "Xóm A", templateKey: "team_office" },
    });
    expect(noKey.status).toBe(400);
    expect(noKey.body.error.code).toBe("idempotency_key_missing");
    const bad = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "k-12345678" },
      json: { name: "", templateKey: "team_office" },
    });
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe("validation_failed");

    const created = await owner.http("/spaces", {
      method: "POST",
      headers: { "Idempotency-Key": "k-12345679" },
      json: { name: "Xóm A", templateKey: "team_office" },
    });
    expect(created.status).toBe(201);
    const spaceId = created.body.spaceId as string;
    expect(created.body.myRole).toBe("owner");

    const mine = await owner.http("/me/spaces");
    expect(mine.body.items[0].space.spaceId).toBe(spaceId);

    const invite = await owner.http(`/spaces/${spaceId}/invites`, { method: "POST", json: {} });
    expect(invite.status).toBe(201);

    const friend = await login("friend@ex.vn");
    expect((await friend.http(`/spaces/${spaceId}`)).status).toBe(404); // private, not a member
    const preview = await friend.http(`/invites/${invite.body.code}`);
    expect(preview.body).toMatchObject({ spaceId, valid: true });
    const accepted = await friend.http(`/invites/${invite.body.code}/accept`, { method: "POST" });
    expect(accepted.status).toBe(201);
    expect(accepted.body.role).toBe("member");

    const members = await owner.http(`/spaces/${spaceId}/members`);
    expect(members.body.items).toHaveLength(2);

    // member cannot change roles; owner can
    const forbidden = await friend.http(`/spaces/${spaceId}/members/${accepted.body.user.userId}`, {
      method: "PATCH",
      json: { role: "admin" },
    });
    expect(forbidden.status).toBe(403);
    const promoted = await owner.http(`/spaces/${spaceId}/members/${accepted.body.user.userId}`, {
      method: "PATCH",
      json: { role: "admin" },
    });
    expect(promoted.body.role).toBe("admin");

    // connection token: shape from the contract, consumed once by "world"
    const ct = await friend.http("/connection-tokens", { method: "POST", json: { spaceId } });
    expect(ct.status).toBe(201);
    expect(ct.body.worldUrl).toBe("ws://world.test/ws");
    const verified = await verifyConnectionToken(deps, ct.body.connectionToken);
    expect(verified).toMatchObject({ spaceId, role: "admin" });
    await expect(verifyConnectionToken(deps, ct.body.connectionToken)).rejects.toThrow();

    // leaving; owner cannot
    expect((await owner.http(`/spaces/${spaceId}/members/me`, { method: "DELETE" })).status).toBe(409);
    expect((await friend.http(`/spaces/${spaceId}/members/me`, { method: "DELETE" })).status).toBe(204);

    // refresh rotates the cookie; logout kills the session
    const refreshed = await owner.http("/auth/refresh", { method: "POST" });
    expect(refreshed.status).toBe(200);
    expect((await owner.http("/me")).status).toBe(200);
    expect((await owner.http("/auth/logout", { method: "POST" })).status).toBe(204);
    const after = await owner.http("/me");
    expect(after.status).toBe(401);
    expect(after.body.error.code).toBe("unauthenticated");
  });

  test("session cookie is httpOnly + SameSite=Lax", async () => {
    const http = client();
    await http("/auth/email/start", {
      method: "POST",
      json: { email: "cookie@ex.vn", humanCheckToken: "x" },
    });
    const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
    const res = await fetch(`${base}/v1/auth/email/verify`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: JSON.stringify({ token }),
    });
    const sc = res.headers.getSetCookie()[0] ?? "";
    expect(sc).toStartWith("xom_rt=");
    expect(sc).toContain("HttpOnly");
    expect(sc).toContain("SameSite=Lax");
  });

  test("magic link login returns the page to go back to, filtered against open redirect", async () => {
    const http = client();
    for (const [redirectPath, expected] of [
      ["/invite/abc123", "/invite/abc123"],
      ["//evil.test", null],
    ] as const) {
      await http("/auth/email/start", {
        method: "POST",
        json: { email: "back@ex.vn", humanCheckToken: "x", redirectPath },
      });
      const token = new URL(mailer.sent.at(-1)!.url).searchParams.get("token")!;
      const res = await http("/auth/email/verify", { method: "POST", json: { token } });
      expect(res.status).toBe(200);
      expect(res.body.redirectPath).toBe(expected);
    }
  });

  test("writes must come from WEB_ORIGIN (or carry a Bearer token) and be JSON", async () => {
    const { http, auth } = await login("csrf@ex.vn");
    const create = { name: "Xóm lạ", templateKey: "team_office" };
    const foreign = await http("/spaces", {
      method: "POST",
      json: create,
      headers: { origin: "http://evil.test", "idempotency-key": crypto.randomUUID() },
    });
    expect(foreign.status).toBe(403);
    // cookie only, no Origin (not a browser request from the web): refused
    const noOrigin = await http("/auth/logout", { method: "POST", headers: { origin: "" } });
    expect(noOrigin.status).toBe(403);
    const form = await http("/auth/email/start", {
      method: "POST",
      body: "email=a@b.vn",
      headers: { "content-type": "application/x-www-form-urlencoded" },
    });
    expect(form.status).toBe(415);
    // Bearer without Origin is fine: a cross-site page cannot attach it
    const viaBearer = await fetch(`${base}/v1/auth/logout`, {
      method: "POST",
      headers: { authorization: `Bearer ${auth.accessToken}` },
    });
    expect(viaBearer.status).toBe(204);
  });

  test("CORS allows only WEB_ORIGIN, with credentials", async () => {
    const ok = await fetch(`${base}/v1/me`, { headers: { origin: ORIGIN } });
    expect(ok.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(ok.headers.get("access-control-allow-credentials")).toBe("true");
    const evil = await fetch(`${base}/v1/me`, { headers: { origin: "http://evil.test" } });
    expect(evil.headers.get("access-control-allow-origin")).not.toBe("http://evil.test");
  });

  test("Google flow redirects, binds the state to a cookie, and rejects a foreign state", async () => {
    const http = client();
    const start = await http("/auth/google/start?redirectPath=/s/x");
    expect(start.status).toBe(302);
    const location = new URL(start.headers.get("location")!);
    const cb = await http(
      `/auth/google/callback?code=${encodeURIComponent("g@ex.vn")}&state=${location.searchParams.get("state")}`,
    );
    expect(cb.status).toBe(302);
    expect(cb.headers.get("location")).toBe(`${ORIGIN}/s/x`);
    expect((await http("/me")).body.email).toBe("g@ex.vn");

    const stranger = client(); // no oauth cookie
    const bad = await stranger(
      `/auth/google/callback?code=g2%40ex.vn&state=${location.searchParams.get("state")}`,
    );
    expect(bad.status).toBe(302);
    expect(bad.headers.get("location")).toContain("/login?error=bad_request");
  });

  test("unknown route and bad JSON use ErrorBody", async () => {
    const r = await fetch(`${base}/v1/nope`);
    expect(r.status).toBe(404);
    expect((await r.json()).error.code).toBe("not_found");
    const bad = await fetch(`${base}/v1/auth/email/start`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: ORIGIN },
      body: "{",
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toBeDefined();
  });
});

describe("loadConfig fails closed", () => {
  const ok = {
    DATABASE_URL: "postgres://x/y",
    WEB_ORIGIN: "https://xom.app",
    WORLD_URL: "wss://world.xom.app/ws",
  };
  test("defaults to production rules", () => {
    expect(loadConfig(ok).cookieSecure).toBe(true);
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "http://xom.app" })).toThrow("https");
    expect(() => loadConfig({ ...ok, WORLD_URL: "ws://w/ws" })).toThrow("wss");
    expect(
      loadConfig({
        ...ok,
        APP_ENV: "dev",
        WEB_ORIGIN: "http://localhost:3000",
        WORLD_URL: "ws://localhost:3002/ws",
      }).cookieSecure,
    ).toBe(false);
  });
  test("rejects wildcard or sloppy origins and missing vars", () => {
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "*" })).toThrow();
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "https://*.xom.app" })).toThrow("wildcard");
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: "https://xom.app/" })).toThrow();
    expect(() => loadConfig({ ...ok, DATABASE_URL: undefined })).toThrow("DATABASE_URL");
    expect(() => loadConfig({ ...ok, WEB_ORIGIN: undefined })).toThrow("WEB_ORIGIN");
  });
});
