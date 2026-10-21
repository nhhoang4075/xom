/** Sessions: refresh tokens (rotation, grace, reuse), access tokens, logout. Real Postgres, own database suffix `auth_sessions` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { DEFAULT_CONFIG, logout, refreshSession, verifyAccessToken } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, signUp, codeOf } = useServices("auth_sessions");

/** HMAC-SHA256(secret, token) base64url, computed here independently of the code under test (spec/05 §2). */
async function expectedNext(token: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(deps.config.refreshTokenSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token)));
  return Buffer.from(mac).toString("base64url");
}

describe("access tokens", () => {
  test("verify returns the user; garbage and other audiences are unauthenticated", async () => {
    const { auth, user } = await signUp("acc");
    expect(await verifyAccessToken(deps, auth.accessToken)).toBe(user.id);
    expect(await codeOf(verifyAccessToken(deps, "garbage"))).toBe("unauthenticated");
    // a JWT from the same key but another audience (OAuth state, cursor) is not an AccessToken
    const other = await deps.signer.sign({ sub: user.id }, { audience: "xom:cursor", ttlSeconds: 60 });
    expect(await codeOf(verifyAccessToken(deps, other))).toBe("unauthenticated");
  });

  test("expires after 15 minutes with token_expired", async () => {
    const { auth } = await signUp("exp");
    expect(DEFAULT_CONFIG.accessTokenTtlSeconds).toBe(900);
    clock.advance(899_000);
    expect(await codeOf(verifyAccessToken(deps, auth.accessToken))).toBe("no error");
    clock.advance(2_000);
    expect(await codeOf(verifyAccessToken(deps, auth.accessToken))).toBe("token_expired");
  });
});

describe("refresh tokens", () => {
  test("the first token is random; rotation gives HMAC-SHA256(secret, old) in the same family", async () => {
    const { session } = await signUp("rot");
    expect(session.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const next = await refreshSession(deps, session.token);
    expect(next.session.token).toBe(await expectedNext(session.token));
    expect(next.auth.accessToken).toBeString();
    const rows = (await deps.db.select().from(schema.refreshTokens)).filter(
      (r) => r.userId === next.session.userId,
    );
    expect(rows).toHaveLength(2);
    expect(new Set(rows.map((r) => r.familyId)).size).toBe(1);
    expect(rows.filter((r) => r.rotatedAt !== null)).toHaveLength(1);
  });

  test("two parallel refreshes with the same token get the SAME next token; family stays alive", async () => {
    const { session } = await signUp("par");
    const [a, b] = await Promise.all([
      refreshSession(deps, session.token),
      refreshSession(deps, session.token),
    ]);
    expect(a.session.token).toBe(b.session.token);
    expect(a.session.token).toBe(await expectedNext(session.token));
    // the chain is not revoked: the next token still rotates
    const c = await refreshSession(deps, a.session.token);
    expect(c.session.token).toBe(await expectedNext(a.session.token));
  });

  test("reuse at 29 s returns the next token; at 31 s revokes the whole family", async () => {
    const { session } = await signUp("grace");
    const next = await refreshSession(deps, session.token);
    clock.advance(29_000);
    const again = await refreshSession(deps, session.token);
    expect(again.session.token).toBe(next.session.token);
    expect(again.session.expiresAt.getTime()).toBe(next.session.expiresAt.getTime());
    clock.advance(2_000); // 31 s after rotated_at
    expect(await codeOf(refreshSession(deps, session.token))).toBe("unauthenticated");
    // whole family revoked, including the token handed out
    expect(await codeOf(refreshSession(deps, next.session.token))).toBe("unauthenticated");
  });

  test("grace window comes from ServiceConfig", async () => {
    expect(DEFAULT_CONFIG.refreshTokenGraceSeconds).toBe(30);
    const { session } = await signUp("cfg");
    await refreshSession(deps, session.token);
    clock.advance(6_000);
    const short = { ...deps, config: { ...deps.config, refreshTokenGraceSeconds: 5 } };
    expect(await codeOf(refreshSession(short, session.token))).toBe("unauthenticated");
  });

  test("expires after the session TTL", async () => {
    const { session } = await signUp("ttl");
    clock.advance((DEFAULT_CONFIG.sessionTtlSeconds + 1) * 1000);
    expect(await codeOf(refreshSession(deps, session.token))).toBe("unauthenticated");
  });

  test("logout revokes the family; unknown tokens are unauthenticated", async () => {
    const { session } = await signUp("out");
    const next = await refreshSession(deps, session.token);
    await logout(deps, next.session.token);
    expect(await codeOf(refreshSession(deps, next.session.token))).toBe("unauthenticated");
    // reuse of the rotated one inside the grace window does not resurrect a revoked chain
    expect(await codeOf(refreshSession(deps, session.token))).toBe("unauthenticated");
    expect(await codeOf(refreshSession(deps, "never-issued"))).toBe("unauthenticated");
  });

  test("the cookie values are not stored in clear", async () => {
    const { session } = await signUp("hash");
    const next = await refreshSession(deps, session.token);
    const rows = await deps.db.select().from(schema.refreshTokens);
    expect(rows.some((r) => r.tokenHash === session.token || r.tokenHash === next.session.token)).toBe(false);
  });
});
