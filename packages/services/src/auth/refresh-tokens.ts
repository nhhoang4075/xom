import { isGuestExpired } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { AuthResult } from "@xom/protocol";
import { and, eq, isNull } from "drizzle-orm";
import { authResult } from "#src/auth/access-tokens.ts";
import type { Deps } from "#src/shared/deps.ts";
import { unauthenticated } from "#src/shared/errors.ts";
import { hmacSha256Base64Url, sha256Hex } from "#src/shared/hash.ts";
import { addSeconds } from "#src/shared/time.ts";
import { getUserById } from "#src/users/profile.ts";

const { refreshTokens, users } = schema;

export interface IssuedSession {
  token: string;
  userId: string;
  expiresAt: Date;
}

export function nextRefreshToken(deps: Pick<Deps, "config">, token: string): Promise<string> {
  return hmacSha256Base64Url(deps.config.refreshTokenSecret, token);
}

export async function createSession(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config">,
  userId: string,
  opts: { userAgent?: string | null } = {},
): Promise<IssuedSession> {
  const token = deps.ids.token(32);
  const expiresAt = addSeconds(deps.clock.now(), deps.config.sessionTtlSeconds);
  await deps.db.insert(refreshTokens).values({
    id: deps.ids.uuid(),
    userId,
    tokenHash: await sha256Hex(token),
    familyId: deps.ids.uuid(),
    userAgent: opts.userAgent?.slice(0, 300) ?? null,
    expiresAt,
  });
  return { token, userId, expiresAt };
}

export async function revokeSession(deps: Pick<Deps, "db" | "clock">, token: string): Promise<void> {
  const [row] = await deps.db
    .select()
    .from(refreshTokens)
    .where(eq(refreshTokens.tokenHash, await sha256Hex(token)))
    .limit(1);
  if (!row) return;
  await revokeFamily(deps.db, deps.clock.now(), row.familyId);
}

async function revokeFamily(db: Pick<Deps["db"], "update">, now: Date, familyId: string): Promise<void> {
  await db
    .update(refreshTokens)
    .set({ revokedAt: now })
    .where(and(eq(refreshTokens.familyId, familyId), isNull(refreshTokens.revokedAt)));
}

type RotateOutcome = { kind: "issued"; userId: string; expiresAt: Date } | { kind: "reject" };

export async function refreshSession(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config" | "signer">,
  token: string,
  userAgent?: string | null,
): Promise<{ session: IssuedSession; auth: AuthResult }> {
  const now = deps.clock.now();
  const hash = await sha256Hex(token);
  const next = await nextRefreshToken(deps, token);
  const nextHash = await sha256Hex(next);
  const outcome = await deps.db.transaction(async (tx): Promise<RotateOutcome> => {
    const [row] = await tx
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, hash))
      .limit(1)
      .for("update");
    if (!row || row.revokedAt) return { kind: "reject" };
    const [user] = await tx
      .select({ guestExpiresAt: users.guestExpiresAt, deletedAt: users.deletedAt })
      .from(users)
      .where(eq(users.id, row.userId))
      .limit(1);
    if (!user || user.deletedAt || isGuestExpired(user.guestExpiresAt, now)) {
      await revokeFamily(tx, now, row.familyId);
      return { kind: "reject" };
    }
    if (row.rotatedAt) {
      const elapsedMs = now.getTime() - row.rotatedAt.getTime();
      if (elapsedMs > deps.config.refreshTokenGraceSeconds * 1000) {
        await revokeFamily(tx, now, row.familyId);
        return { kind: "reject" };
      }
      const [issued] = await tx
        .select()
        .from(refreshTokens)
        .where(and(eq(refreshTokens.tokenHash, nextHash), eq(refreshTokens.familyId, row.familyId)))
        .limit(1);
      if (!issued || issued.revokedAt || issued.expiresAt <= now) return { kind: "reject" };
      return { kind: "issued", userId: issued.userId, expiresAt: issued.expiresAt };
    }
    if (row.expiresAt <= now) return { kind: "reject" };
    const expiresAt = addSeconds(now, deps.config.sessionTtlSeconds);
    await tx.update(refreshTokens).set({ rotatedAt: now }).where(eq(refreshTokens.id, row.id));
    await tx.insert(refreshTokens).values({
      id: deps.ids.uuid(),
      userId: row.userId,
      tokenHash: nextHash,
      familyId: row.familyId,
      userAgent: userAgent?.slice(0, 300) ?? null,
      expiresAt,
    });
    return { kind: "issued", userId: row.userId, expiresAt };
  });
  if (outcome.kind === "reject") throw unauthenticated("Phiên đăng nhập không còn hiệu lực.");
  const user = await getUserById(deps, outcome.userId);
  if (!user) throw unauthenticated();
  return {
    session: { token: next, userId: user.id, expiresAt: outcome.expiresAt },
    auth: await authResult(deps, user),
  };
}
