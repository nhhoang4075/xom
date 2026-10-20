import type { Role } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { ConnectionTokenResponse } from "@xom/protocol";
import { and, eq, gt, isNull } from "drizzle-orm";
import type { Deps, WorldDeps } from "#src/shared/deps.ts";
import { unauthenticated } from "#src/shared/errors.ts";
import { sha256Hex } from "#src/shared/hash.ts";
import { addSeconds } from "#src/shared/time.ts";
import { getRole, requireMember } from "#src/spaces/spaces.ts";

const { connectionTokens, spaceBans } = schema;

/**
 * Cấp ConnectionToken để mở WebSocket tới world (phía api; spec/05 §2).
 * Chỉ thành viên của xóm mới được cấp (không thì `forbidden`/`not_found` từ `requireMember`). Token là chuỗi ngẫu nhiên 256-bit, DB chỉ lưu SHA-256, sống 30 giây, dùng một lần.
 * Lưu thành một dòng DB thay vì token ký + bảng jti: việc tiêu thụ phải là một UPDATE nguyên tử dùng chung cho mọi tiến trình world, nên token ký cũng cần dòng này để đảm bảo dùng một lần.
 */
export async function issueConnectionToken(
  deps: Pick<Deps, "db" | "clock" | "ids" | "config">,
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

/** Kết quả xác thực ConnectionToken: user nào, vào xóm nào, với vai trò gì lúc đó. */
export interface VerifiedConnection {
  userId: string;
  spaceId: string;
  role: Role;
}

/**
 * Phía world (chỉ cần `db` và `clock`): tiêu thụ ConnectionToken nguyên tử bằng một UPDATE đặt `consumedAt`.
 * Dùng lần hai, hết hạn, không tồn tại, người dùng không còn là thành viên hoặc đã bị cấm (`space_bans`) đều ném `unauthenticated` (đóng kết nối). Trả `userId`, `spaceId` và `role`.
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
