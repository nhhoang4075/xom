/** Đọc hồ sơ và vai trò thành viên cho world khi nhận kết nối (chỉ đọc). */
import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import type { Role } from "@xom/core/rules";
import type { JoinParams } from "@xom/core/sim";
import { schema } from "@xom/db";
import { Look } from "@xom/protocol";
import { and, eq, inArray } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { users, zones, zoneAccess, spaceMembers, spaceBans } = schema;

const defaultLook: Look = {
  body: DEFAULT_LOOK.body.itemKey,
  skin: DEFAULT_LOOK.skin.itemKey,
  eyes: DEFAULT_LOOK.eyes.itemKey,
  hair: DEFAULT_LOOK.hair.itemKey,
  top: DEFAULT_LOOK.top.itemKey,
  bottom: DEFAULT_LOOK.bottom.itemKey,
  shoes: DEFAULT_LOOK.shoes.itemKey,
  accessory: null,
};

/** Hồ sơ thành viên để gọi `SpaceSim.join` (tên, diện mạo, vai trò, zone được phép vào); chưa gồm vị trí đã lưu và phiên tập trung. */
export type MemberProfile = Omit<JoinParams, "savedPosition" | "focusSession">;

/**
 * Đọc hồ sơ để `SpaceSim.join` một thành viên; `role` lấy từ connection token vừa dùng. Trả `null` nếu tài khoản không còn (đã xoá).
 * Diện mạo (`look`) hỏng thì dùng diện mạo mặc định.
 */
export async function loadMemberProfile(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userId: string,
  role: Role,
): Promise<MemberProfile | null> {
  const { db } = deps;
  const [u] = await db
    .select({
      handle: users.handle,
      displayName: users.displayName,
      look: users.look,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u || u.deletedAt) return null;
  const access = await db
    .select({ zoneId: zoneAccess.zoneId })
    .from(zoneAccess)
    .innerJoin(zones, eq(zones.id, zoneAccess.zoneId))
    .where(and(eq(zoneAccess.userId, userId), eq(zones.spaceId, spaceId)));
  const parsed = Look.safeParse({ ...defaultLook, ...(u.look as object) });
  return {
    userId,
    handle: u.handle,
    displayName: u.displayName,
    look: parsed.success ? parsed.data : defaultLook,
    role,
    zoneAccess: access.map((a) => a.zoneId),
    // TODO: saved position. No table stores it yet (spec/06), so every join spawns.
  };
}

/**
 * Vai trò hiện tại của những người trong `userIds` vẫn còn là thành viên xóm và không bị cấm. Ai vắng mặt trong kết quả là đã bị mời ra hoặc cấm từ lúc kết nối.
 * Lưới an toàn của world bên cạnh BusEvent `member.left` (world kiểm tra định kỳ mỗi `MEMBERSHIP_RECHECK_MS`).
 */
export async function currentMembers(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userIds: readonly string[],
): Promise<Map<string, Role>> {
  const { db } = deps;
  if (userIds.length === 0) return new Map();
  const [members, bans] = await Promise.all([
    db
      .select({ userId: spaceMembers.userId, role: spaceMembers.role })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.userId, [...userIds]))),
    db
      .select({ userId: spaceBans.userId })
      .from(spaceBans)
      .where(and(eq(spaceBans.spaceId, spaceId), inArray(spaceBans.userId, [...userIds]))),
  ]);
  const banned = new Set(bans.map((b) => b.userId));
  return new Map(members.filter((m) => !banned.has(m.userId)).map((m) => [m.userId, m.role as Role]));
}
