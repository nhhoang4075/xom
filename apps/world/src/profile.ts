/** Read-side queries world needs to build a SpaceSim and join members (world never writes these tables). */
import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import type { Role } from "@xom/core/rules";
import { type JoinParams, type MapData, templateMap } from "@xom/core/sim";
import { type Db, schema } from "@xom/db";
import { Look } from "@xom/protocol";
import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

const { users, spaces, zones, zoneAccess, spaceMembers, spaceBans, userSettings, follows } = schema;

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

/** Bản đồ đã nạp cho một xóm: dữ liệu để dựng `SpaceSim` và danh sách zone có trong DB. */
export interface SpaceMap {
  /** Dữ liệu bản đồ (lưới va chạm, zone, điểm xuất hiện) đưa cho `SpaceSim`. */
  data: MapData;
  /** Zone ids that exist in the `zones` table for this space: only these can be written to zone_visits/chat. */
  persistedZoneIds: Set<string>;
}

/**
 * Nạp bản đồ của một xóm. Dùng `templateMap(template_key)` (hiện mọi mẫu trả `TEST_MAP_DATA`) vì chưa có dữ liệu bản đồ theo từng xóm (template, `maps:build`, `grid.json`, spec/12).
 * Zone trên bản đồ được ghép với dòng bảng `zones` của xóm qua `zone_key = mapKey`; dòng khớp cung cấp id, tên, `privacy`, `mode` thật. Zone không có dòng giữ id mẫu và không được ghi DB.
 */
export async function loadSpaceMap(db: Db, spaceId: string): Promise<SpaceMap> {
  const [space] = await db
    .select({ templateKey: spaces.templateKey })
    .from(spaces)
    .where(eq(spaces.id, spaceId));
  const base = templateMap(space?.templateKey ?? "");
  const rows = await db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const byKey = new Map(rows.map((r) => [r.zoneKey, r]));
  const persistedZoneIds = new Set<string>();
  const data: MapData = {
    ...base,
    zones: base.zones.map((z) => {
      const row = byKey.get(z.mapKey);
      if (!row) return z;
      persistedZoneIds.add(row.id);
      return { ...z, zoneId: row.id, name: row.name, privacy: row.privacy, mode: row.mode };
    }),
  };
  return { data, persistedZoneIds };
}

/** Hồ sơ thành viên để gọi `SpaceSim.join` (tên, diện mạo, vai trò, zone được phép vào); chưa gồm vị trí đã lưu và phiên tập trung. */
export type MemberProfile = Omit<JoinParams, "savedPosition" | "focusSession">;

/**
 * Đọc hồ sơ để `SpaceSim.join` một thành viên; `role` lấy từ connection token vừa dùng. Trả `null` nếu tài khoản không còn (đã xoá).
 * Diện mạo (`look`) hỏng thì dùng diện mạo mặc định.
 */
export async function loadMemberProfile(
  db: Db,
  spaceId: string,
  userId: string,
  role: Role,
): Promise<MemberProfile | null> {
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
 * Tạm thay cho các BusEvent `member.*` cho tới khi có Redis.
 */
export async function currentMembers(
  db: Db,
  spaceId: string,
  userIds: readonly string[],
): Promise<Map<string, Role>> {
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

/**
 * Kết quả {@link checkDm}.
 * - `ok`: gửi được
 * - `forbidden`: người nhận chặn theo cài đặt riêng tư
 * - `not_found`: người nhận không tồn tại hoặc đã xoá
 */
export type DmVerdict = "ok" | "forbidden" | "not_found";

/**
 * Kiểm tra người gửi có được nhắn tin riêng (`dm`) cho người nhận không, theo `UserSettings.privacy.dmFrom` của người nhận (spec/04 §9).
 * Mặc định `shared_spaces` (chung ít nhất một xóm); `everyone` cho tất cả; `following` khi người nhận theo dõi người gửi.
 */
export async function checkDm(db: Db, senderId: string, recipientId: string): Promise<DmVerdict> {
  const [r] = await db
    .select({ deletedAt: users.deletedAt, settings: userSettings.settings })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, recipientId))
    .limit(1);
  if (!r || r.deletedAt) return "not_found";
  const dmFrom = (r.settings as { privacy?: { dmFrom?: string } } | null)?.privacy?.dmFrom ?? "shared_spaces";
  switch (dmFrom) {
    case "everyone":
      return "ok";
    case "shared_spaces": {
      const mine = alias(spaceMembers, "mine");
      const rows = await db
        .select({ spaceId: mine.spaceId })
        .from(mine)
        .innerJoin(spaceMembers, eq(spaceMembers.spaceId, mine.spaceId))
        .where(and(eq(mine.userId, senderId), eq(spaceMembers.userId, recipientId)))
        .limit(1);
      return rows.length > 0 ? "ok" : "forbidden";
    }
    case "following": {
      const rows = await db
        .select({ id: follows.id })
        .from(follows)
        .where(
          and(
            eq(follows.followerId, recipientId),
            eq(follows.targetKind, "user"),
            eq(follows.targetUserId, senderId),
          ),
        )
        .limit(1);
      return rows.length > 0 ? "ok" : "forbidden";
    }
    default:
      return "forbidden";
  }
}
