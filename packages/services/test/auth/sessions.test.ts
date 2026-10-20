/** Sessions: refresh tokens, access tokens, logout. Real Postgres, own database suffix `auth_sessions` (see ./setup.ts). */
import { describe, expect, test } from "bun:test";
import { authenticate, DEFAULT_CONFIG, logout, refreshSession } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, signUp, codeOf } = useServices("auth_sessions");

describe("sessions", () => {
  test("lookup, access token, logout revokes", async () => {
    const { session, auth, user } = await signUp("sess");
    expect(await authenticate(deps, { sessionToken: session.token })).toBe(user.id);
    expect(await authenticate(deps, { bearer: auth.accessToken })).toBe(user.id);
    expect(await authenticate(deps, { sessionToken: "garbage" })).toBeNull();
    expect(await authenticate(deps, {})).toBeNull();
    await logout(deps, session.token);
    expect(await authenticate(deps, { sessionToken: session.token })).toBeNull();
  });

  test("expires after the session TTL", async () => {
    const { session } = await signUp("exp");
    clock.advance((DEFAULT_CONFIG.sessionTtlSeconds + 1) * 1000);
    expect(await authenticate(deps, { sessionToken: session.token })).toBeNull();
  });

  test("access token expires after 15 minutes", async () => {
    const { auth } = await signUp("acc");
    clock.advance(DEFAULT_CONFIG.accessTokenTtlSeconds * 1000 + 1000);
    expect(await authenticate(deps, { bearer: auth.accessToken })).toBeNull();
  });

  test("refresh rotates; reusing the old token revokes the family", async () => {
    const { session } = await signUp("rot");
    const next = await refreshSession(deps, session.token);
    expect(next.session.token).not.toBe(session.token);
    expect(await authenticate(deps, { sessionToken: session.token })).toBeNull();
    expect(await authenticate(deps, { sessionToken: next.session.token })).not.toBeNull();
    expect(await codeOf(refreshSession(deps, session.token))).toBe("unauthenticated");
    expect(await authenticate(deps, { sessionToken: next.session.token })).toBeNull();
  });

  test("the cookie value is not stored in clear", async () => {
    const { session } = await signUp("hash");
    const rows = await deps.db.select().from(schema.refreshTokens);
    expect(rows.some((r) => r.tokenHash === session.token)).toBe(false);
  });
});
