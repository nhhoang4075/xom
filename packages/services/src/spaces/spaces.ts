import type { Role } from "@xom/core/rules";
import { templateMap } from "@xom/core/sim";
import { schema } from "@xom/db";
import type { CreateSpaceRequest, Space } from "@xom/protocol";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";

const { spaces, spaceMembers, zones } = schema;
/** Một dòng bảng `spaces` đọc từ DB. */
export type SpaceRow = typeof spaces.$inferSelect;

/**
 * Các khoá mẫu xóm (Template) hiện có (spec/12 §8). Bản đồ do apps/web phục vụ; api chỉ cần kiểm tra khoá hợp lệ.
 */
export const TEMPLATE_KEYS = ["team_office", "club_house", "class_hall", "cozy_house"] as const;

/** Đếm số thành viên của một xóm. */
export async function memberCount(deps: Pick<Deps, "db">, spaceId: string): Promise<number> {
  const [r] = await deps.db
    .select({ n: count() })
    .from(spaceMembers)
    .where(eq(spaceMembers.spaceId, spaceId));
  return r?.n ?? 0;
}

/**
 * Đổi dòng `spaces` thành DTO `Space` cho người xem có vai trò `myRole` (null nếu không phải thành viên).
 * Cấp xóm và sao hiện là giá trị tạm (cấp 1, sao tối thiểu) cho tới khi nối với phần kinh tế; `onlineCount` luôn 0 vì presence nằm ở world.
 */
export async function toSpace(deps: Pick<Deps, "db">, s: SpaceRow, myRole: Role | null): Promise<Space> {
  return {
    spaceId: s.id,
    name: s.name,
    slug: s.slug,
    description: s.description ?? "",
    templateKey: s.templateKey,
    visibility: s.visibility,
    photoKey: s.photoKey,
    // level and stars come from the economy slice; a new xóm is level 1 with the minimum rating
    spaceLevel: 1,
    stars: { utility: 0, scenery: 0, total: 1 },
    memberCount: await memberCount(deps, s.id),
    // presence lives in apps/world (Redis); api does not know it
    onlineCount: 0,
    myRole,
    createdAt: s.createdAt.toISOString(),
  };
}

/** Vai trò của user trong xóm, hoặc `null` nếu không phải thành viên. */
export async function getRole(deps: Pick<Deps, "db">, spaceId: string, userId: string): Promise<Role | null> {
  const [m] = await deps.db
    .select({ role: spaceMembers.role })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))
    .limit(1);
  return m?.role ?? null;
}

/** Tìm xóm còn sống (chưa bị xoá mềm `deletedAt`), hoặc `null`. */
export async function findSpace(deps: Pick<Deps, "db">, spaceId: string): Promise<SpaceRow | null> {
  const [s] = await deps.db
    .select()
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .limit(1);
  return s ?? null;
}

/**
 * Bắt buộc người gọi là thành viên của xóm: trả xóm và vai trò.
 * Lỗi: xóm không có hoặc đã xoá thì `not_found` (404); có xóm nhưng không phải thành viên thì `forbidden` (403).
 */
export async function requireMember(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userId: string,
): Promise<{ space: SpaceRow; role: Role }> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  const role = await getRole(deps, spaceId, userId);
  if (!role) throw forbidden("Bạn không phải thành viên của xóm này.");
  return { space, role };
}

/**
 * Tạo xóm mới và đặt người tạo làm `owner`, trong một transaction (bảng `spaces` + `space_members` + một hàng `zones` cho mỗi zone của bản đồ mẫu).
 * Lỗi: khoá mẫu không có trong {@link TEMPLATE_KEYS} thì `validation_failed`; đã làm chủ đủ `maxOwnedSpaces` xóm thì `quota_exceeded`.
 */
export async function createSpace(
  deps: Pick<Deps, "db" | "ids" | "config">,
  userId: string,
  input: z.output<typeof CreateSpaceRequest>,
): Promise<Space> {
  if (!(TEMPLATE_KEYS as readonly string[]).includes(input.templateKey))
    throw new AppError("validation_failed", "Mẫu xóm không tồn tại.", { templateKey: input.templateKey });
  const [owned] = await deps.db
    .select({ n: count() })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), eq(spaceMembers.role, "owner"), isNull(spaces.deletedAt)));
  if ((owned?.n ?? 0) >= deps.config.maxOwnedSpaces)
    throw new AppError("quota_exceeded", `Bạn chỉ làm chủ tối đa ${deps.config.maxOwnedSpaces} xóm.`);

  const spaceId = deps.ids.uuid();
  const row = await deps.db.transaction(async (tx) => {
    const [s] = await tx
      .insert(spaces)
      .values({
        id: spaceId,
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        templateKey: input.templateKey,
        createdBy: userId,
      })
      .returning();
    await tx.insert(spaceMembers).values({ spaceId, userId, role: "owner" });
    // spec/06: one `zones` row per `zone:<key>` in the template map, default name from the template
    const mapZones = templateMap(input.templateKey).zones;
    if (mapZones.length > 0)
      await tx.insert(zones).values(
        mapZones.map((z) => ({
          id: deps.ids.uuid(),
          spaceId,
          zoneKey: z.mapKey,
          name: z.name,
          privacy: z.privacy,
          mode: z.mode,
        })),
      );
    if (!s) throw new Error("space insert failed");
    return s;
  });
  return toSpace(deps, row, "owner");
}

/**
 * Danh sách xóm mà user là thành viên kèm cài đặt trong xóm (MemberSettings). Xóm ghim lên đầu, còn lại mới tham gia trước.
 */
export async function listMySpaces(deps: Pick<Deps, "db">, userId: string) {
  const rows = await deps.db
    .select({
      space: spaces,
      role: spaceMembers.role,
      settings: spaceMembers.settings,
      joined: spaceMembers.createdAt,
    })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), isNull(spaces.deletedAt)))
    .orderBy(desc(spaceMembers.createdAt));
  const items = await Promise.all(
    rows.map(async (r) => ({
      space: await toSpace(deps, r.space, r.role),
      memberSettings: toMemberSettings(r.settings, r.joined),
    })),
  );
  // pinned first, then newest
  items.sort((a, b) => Number(b.memberSettings.pinned) - Number(a.memberSettings.pinned));
  return { items };
}

function toMemberSettings(raw: Record<string, unknown>, updatedAt: Date) {
  return {
    version: 1,
    revision: typeof raw.revision === "number" ? raw.revision : 0,
    muteSpace: raw.muteSpace === true,
    muteSpaceChat: raw.muteSpaceChat === true,
    pinned: raw.pinned === true,
    updatedAt: updatedAt.toISOString(),
  };
}

/**
 * Xem một xóm. Xóm `public`/`unlisted`: ai cũng xem được; `private`: chỉ thành viên, người khác nhận `not_found` để không lộ xóm có tồn tại.
 */
export async function getSpace(
  deps: Pick<Deps, "db">,
  spaceId: string,
  viewerId: string | null,
): Promise<Space> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  const role = viewerId ? await getRole(deps, spaceId, viewerId) : null;
  if (space.visibility === "private" && !role) throw notFound("Không tìm thấy xóm.");
  return toSpace(deps, space, role);
}
