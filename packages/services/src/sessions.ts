import { schema } from "@xom/db";
import { and, eq, isNull } from "drizzle-orm";
import { addSeconds, type Deps } from "./deps.ts";
import type { AuthResult } from "./dto.ts";
import { unauthenticated } from "./errors.ts";
import { sha256Hex } from "./hash.ts";
import { getUserById, toMe } from "./users.ts";

const { refreshTokens } = schema;

/**
 * A session is a row of `refresh_tokens`: an opaque random value in the httpOnly cookie `xom_rt`,
 * only its SHA-256 stored. Lookup does not rotate; `refreshSession` rotates and detects reuse.
 */
export interface IssuedSession {
  token: string;
  userId: string;
  expiresAt: Date;
}

export async function createSession(
  deps: Deps,
  userId: string,
  opts: { userAgent?: string | null; familyId?: string } = {},
): Promise<IssuedSession> {
  const token = deps.ids.token(32);
  const expiresAt = addSeconds(deps.clock.now(), deps.config.sessionTtlSeconds);
  await deps.db.insert(refreshTokens).values({
    id: deps.ids.uuid(),
    userId,
    tokenHash: await sha256Hex(token),
    familyId: opts.familyId ?? deps.ids.uuid(),
    userAgent: opts.userAgent?.slice(0, 300) ?? null,
    expiresAt,
  });
  return { token, userId, expiresAt };
}

/** The user id behind a live session cookie, or null (unknown, rotated, revoked, expired, deleted user). */
export async function getSessionUserId(deps: Deps, token: string): Promise<string | null> {
  const [row] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, await sha256Hex(token)))
    .limit(1);
  if (!row || row.revokedAt || row.rotatedAt || row.expiresAt <= deps.clock.now()) return null;
  const user = await getUserById(deps, row.userId);
  return user ? user.id : null;
}

/** Revoke the whole family of this token (logout). Unknown tokens are ignored. */
export async function revokeSession(deps: Deps, token: string): Promise<void> {
  const [row] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, await sha256Hex(token)))
    .limit(1);
  if (!row) return;
  await revokeFamily(deps, row.familyId);
}

async function revokeFamily(deps: Deps, familyId: string): Promise<void> {
  await deps.db
    .update(refreshTokens)
    .set({ revokedAt: deps.clock.now() })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
}

/** Rotate the cookie value. Reusing an already rotated token revokes the whole family. */
export async function refreshSession(
  deps: Deps,
  token: string,
  userAgent?: string | null,
): Promise<{ session: IssuedSession; auth: AuthResult }> {
  const now = deps.clock.now();
  const hash = await sha256Hex(token);
  // atomic claim: only one concurrent caller can rotate a given token
  const [claimed] = await deps.db
    .update(refreshTokens)
    .set({ rotatedAt: now })
    .where(
      and(
        eq(refreshTokens.tokenHash, hash),
        isNull(refreshTokens.rotatedAt),
        isNull(refreshTokens.revokedAt),
      ),
    )
    .returning();
  if (!claimed || claimed.expiresAt <= now) {
    const [old] = await deps.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash))
      .limit(1);
    if (old?.rotatedAt) await revokeFamily(deps, old.familyId);
    throw unauthenticated("Phiên đăng nhập không còn hiệu lực.");
  }
  const user = await getUserById(deps, claimed.userId);
  if (!user) throw unauthenticated();
  const session = await createSession(deps, user.id, { userAgent, familyId: claimed.familyId });
  return { session, auth: await authResult(deps, user) };
}

export async function issueAccessToken(
  deps: Deps,
  userId: string,
): Promise<{ accessToken: string; accessTokenExpiresAt: string }> {
  const ttl = deps.config.accessTokenTtlSeconds;
  return {
    accessToken: await deps.signer.sign({ k: "access", sub: userId }, ttl),
    accessTokenExpiresAt: addSeconds(deps.clock.now(), ttl).toISOString(),
  };
}

export async function verifyAccessToken(deps: Deps, token: string): Promise<string | null> {
  const p = await deps.signer.verify(token);
  if (!p || p.k !== "access" || typeof p.sub !== "string") return null;
  return (await getUserById(deps, p.sub)) ? p.sub : null;
}

export async function authResult(deps: Deps, user: NonNullable<Awaited<ReturnType<typeof getUserById>>>) {
  return { ...(await issueAccessToken(deps, user.id)), user: toMe(user) } satisfies AuthResult;
}

/** Resolve the caller from a session cookie value and/or a Bearer access token. */
export async function authenticate(
  deps: Deps,
  creds: { sessionToken?: string | null; bearer?: string | null },
): Promise<string | null> {
  if (creds.bearer) {
    const id = await verifyAccessToken(deps, creds.bearer);
    if (id) return id;
  }
  if (creds.sessionToken) return getSessionUserId(deps, creds.sessionToken);
  return null;
}
