import type { Role } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, eq, gt, isNull } from "drizzle-orm";
import { addSeconds, type Deps, type WorldDeps } from "./deps.ts";
import type { ConnectionTokenResponse } from "./dto.ts";
import { unauthenticated } from "./errors.ts";
import { sha256Hex } from "./hash.ts";
import { getRole, requireMember } from "./spaces.ts";

const { connectionTokens, spaceBans } = schema;

/**
 * api side. Opaque 256-bit token, only its SHA-256 is stored, valid 30 s, single use.
 * Why a DB row and not a signed token + jti table: consuming must be one atomic UPDATE shared by every
 * world process, and a signed token would need the same row anyway for single use.
 */
export async function issueConnectionToken(
  deps: Deps,
  userId: string,
  spaceId: string,
): Promise<ConnectionTokenResponse> {
  await requireMember(deps, spaceId, userId);
  const token = deps.ids.token(32);
  const expiresAt = addSeconds(deps.clock.now(), deps.config.connectionTokenTtlSeconds);
  await deps.db.insert(connectionTokens).values({
    id: deps.ids.uuid(),
    tokenHash: await sha256Hex(token),
    userId,
    spaceId,
    expiresAt,
  });
  return { connectionToken: token, worldUrl: deps.config.worldUrl, expiresAt: expiresAt.toISOString() };
}

export interface VerifiedConnection {
  userId: string;
  spaceId: string;
  role: Role;
}

/**
 * world side (needs only `db` and `clock`, no Nest). Consumes the token atomically: a second call, an expired
 * token, an unknown token, or a user who is no longer a member / is banned all fail with `unauthenticated`.
 */
export async function verifyConnectionToken(deps: WorldDeps, token: string): Promise<VerifiedConnection> {
  const now = deps.clock.now();
  const [row] = await deps.db
    .update(connectionTokens)
    .set({ consumedAt: now })
    .where(
      and(
        eq(connectionTokens.tokenHash, await sha256Hex(token)),
        isNull(connectionTokens.consumedAt),
        gt(connectionTokens.expiresAt, now),
      ),
    )
    .returning();
  if (!row) throw unauthenticated("Token kết nối không hợp lệ hoặc đã hết hạn.");
  const role = await getRole(deps, row.spaceId, row.userId);
  if (!role) throw unauthenticated("Bạn không còn là thành viên của xóm này.");
  const [ban] = await deps.db
    .select({ userId: spaceBans.userId })
    .from(spaceBans)
    .where(and(eq(spaceBans.spaceId, row.spaceId), eq(spaceBans.userId, row.userId)))
    .limit(1);
  if (ban) throw unauthenticated("Bạn đã bị cấm khỏi xóm này.");
  return { userId: row.userId, spaceId: row.spaceId, role };
}
