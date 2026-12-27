import { canSeePresence, DEFAULT_PRESENCE_AUDIENCE, type Role } from "@xom/core/rules";
import { templateBuiltinItems, templateMap } from "@xom/core/sim";
import { type DbOrTx, listFriendMemberships, schema } from "@xom/db";
import type { CreateSpaceRequest, MemberSettings, Space, UpdateMemberSettingsRequest } from "@xom/protocol";
import { and, asc, count, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { readSpaceLevel, readSpaceLevels } from "#src/economy/space-level.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { creatorTimezone, effectiveSpaceTimezone } from "#src/spaces/space-timezone.ts";

import { TEMPLATE_KEYS } from "./templates.ts";

const { spaces, spaceItems, spaceMembers, zones, userSettings } = schema;
/** Một dòng bảng `spaces` đọc từ DB. */
export type SpaceRow = typeof spaces.$inferSelect;

export { TEMPLATE_KEYS } from "./templates.ts";

export async function memberCounts(deps: Pick<Deps, "db">, spaceIds: string[]): Promise<Map<string, number>> {
  if (!spaceIds.length) return new Map();
  const rows = await deps.db
    .select({ spaceId: spaceMembers.spaceId, n: count() })
    .from(spaceMembers)
    .where(inArray(spaceMembers.spaceId, spaceIds))
    .groupBy(spaceMembers.spaceId);
  return new Map(rows.map((r) => [r.spaceId, r.n]));
}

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
 * Stars are provisional; online presence is managed by World.
 */
export async function toSpace(
  deps: Pick<Deps, "db" | "clock">,
  s: SpaceRow,
  myRole: Role | null,
  knownMemberCount?: number,
  knownSpaceLevel?: Space["spaceLevel"],
): Promise<Space> {
  const timezone = effectiveSpaceTimezone(s, deps.clock.now().getTime());
  return {
    spaceId: s.id,
    name: s.name,
    slug: s.slug,
    description: s.description ?? "",
    templateKey: s.templateKey,
    visibility: s.visibility,
    joinPolicy: s.joinPolicy,
    ...(timezone === null ? {} : { timezone }),
    photoKey: s.photoKey,
    spaceLevel: knownSpaceLevel ?? (await readSpaceLevel(deps, s.id)),
    stars: { utility: 0, scenery: 0, total: 1 },
    memberCount: knownMemberCount ?? (await memberCount(deps, s.id)),
    // presence lives in apps/world (Redis); api does not know it
    onlineCount: 0,
    myRole,
    createdAt: s.createdAt.toISOString(),
  };
}

/** Vai trò của user trong xóm, hoặc `null` nếu không phải thành viên. */
export async function getRole(deps: { db: DbOrTx }, spaceId: string, userId: string): Promise<Role | null> {
  const [m] = await deps.db
    .select({ role: spaceMembers.role })
    .from(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))
    .limit(1);
  return m?.role ?? null;
}

/** Tìm xóm còn sống (chưa bị xoá mềm `deletedAt`), hoặc `null`. */
export async function findSpace(deps: { db: DbOrTx }, spaceId: string): Promise<SpaceRow | null> {
  const [s] = await deps.db
    .select()
    .from(spaces)
    .where(and(eq(spaces.id, spaceId), isNull(spaces.deletedAt)))
    .limit(1);
  return s ?? null;
}

/**
 * Bắt buộc người gọi là thành viên của xóm: trả xóm và vai trò.
 * Lỗi: xóm không có hoặc đã xoá thì `not_found` (404).
 * Có xóm nhưng không phải thành viên: nếu xóm riêng tư (`private`) thì `not_found` (404) để không lộ sự tồn tại của xóm (spec/05 §3); xóm công khai/unlisted thì `forbidden` (403).
 */
export async function requireMember(
  deps: { db: DbOrTx },
  spaceId: string,
  userId: string,
): Promise<{ space: SpaceRow; role: Role }> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  const role = await getRole(deps, spaceId, userId);
  if (!role) {
    if (space.visibility === "private") throw notFound("Không tìm thấy xóm.");
    throw forbidden("Bạn không phải thành viên của xóm này.");
  }
  return { space, role };
}

/**
 * Creates a xóm with the creator as `owner` in one transaction: `spaces`, `space_members`, one `zones` row per zone of the template map and one built-in `space_items` row per template object (spec/12 §4.5).
 * Lỗi: khoá mẫu không có trong {@link TEMPLATE_KEYS} thì `validation_failed`; đã làm chủ đủ `maxOwnedSpaces` xóm thì `quota_exceeded`.
 */
export async function createSpace(
  deps: Pick<Deps, "db" | "ids" | "config" | "clock">,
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
  const timezone = await creatorTimezone(deps, userId);
  const row = await deps.db.transaction(async (tx) => {
    const [s] = await tx
      .insert(spaces)
      .values({
        id: spaceId,
        name: input.name,
        description: input.description,
        visibility: input.visibility,
        templateKey: input.templateKey,
        timezone,
        createdBy: userId,
      })
      .returning();
    await tx.insert(spaceMembers).values({ spaceId, userId, role: "owner" });
    // spec/06: one `zones` row per `zone:<key>` in the template map, default name from the template
    const zoneRows = templateMap(input.templateKey).zones.map((z) => ({
      id: deps.ids.uuid(),
      spaceId,
      zoneKey: z.mapKey,
      name: z.name,
      privacy: z.privacy,
      mode: z.mode,
    }));
    if (zoneRows.length > 0) await tx.insert(zones).values(zoneRows);
    const zoneIdOf = new Map(zoneRows.map((z) => [z.zoneKey, z.id]));
    const builtinItems = templateBuiltinItems(input.templateKey);
    if (builtinItems.length > 0)
      await tx.insert(spaceItems).values(
        builtinItems.map((item) => {
          const zoneId = item.zoneKey === null ? null : zoneIdOf.get(item.zoneKey);
          if (zoneId === undefined)
            throw new Error(`template item ${item.templateObjectKey} has no zone row`);
          return {
            id: deps.ids.uuid(),
            spaceId,
            itemKey: item.itemKey,
            zoneId,
            tx: item.tx,
            ty: item.ty,
            dir: item.dir,
            builtin: true,
            templateObjectKey: item.templateObjectKey,
          };
        }),
      );
    if (!s) throw new Error("space insert failed");
    return s;
  });
  return toSpace(deps, row, "owner");
}

/**
 * Đổi dữ liệu cài đặt thành viên (jsonb settings + settings_version + updatedAt) thành DTO `MemberSettings`.
 */
export function toMemberSettings(
  raw: Record<string, unknown>,
  version: number,
  updatedAt: Date | string,
): MemberSettings {
  return {
    version: 1,
    revision: version,
    muteSpace: raw.muteSpace === true,
    muteSpaceChat: raw.muteSpaceChat === true,
    pinned: raw.pinned === true,
    updatedAt: updatedAt instanceof Date ? updatedAt.toISOString() : (updatedAt ?? new Date().toISOString()),
  };
}

/**
 * Danh sách xóm mà user là thành viên kèm cài đặt trong xóm (MemberSettings). Xóm ghim lên đầu, còn lại mới tham gia trước.
 */
export async function listMySpaces(deps: Pick<Deps, "db" | "clock">, userId: string) {
  const rows = await deps.db
    .select({
      space: spaces,
      role: spaceMembers.role,
      settings: spaceMembers.settings,
      settingsVersion: spaceMembers.settingsVersion,
      joined: spaceMembers.createdAt,
      updatedAt: spaceMembers.updatedAt,
    })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.userId, userId), isNull(spaces.deletedAt)))
    .orderBy(desc(spaceMembers.createdAt));
  const spaceIds = rows.map((r) => r.space.id);
  const [counts, levels] = await Promise.all([memberCounts(deps, spaceIds), readSpaceLevels(deps, spaceIds)]);
  const items = await Promise.all(
    rows.map(async (r) => ({
      space: await toSpace(deps, r.space, r.role, counts.get(r.space.id) ?? 0, levels.get(r.space.id) ?? 1),
      memberSettings: toMemberSettings(r.settings, r.settingsVersion, r.updatedAt),
    })),
  );
  // pinned first, then newest
  items.sort((a, b) => Number(b.memberSettings.pinned) - Number(a.memberSettings.pinned));
  return { items };
}

/**
 * Lấy cài đặt của tôi trong một xóm (`GET /spaces/:spaceId/members/me/settings`).
 * Ném `not_found` nếu không tìm thấy thành viên hoặc xóm đã xoá.
 */
export async function getMemberSettings(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userId: string,
): Promise<MemberSettings> {
  const [member] = await deps.db
    .select({
      settings: spaceMembers.settings,
      settingsVersion: spaceMembers.settingsVersion,
      updatedAt: spaceMembers.updatedAt,
    })
    .from(spaceMembers)
    .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId), isNull(spaces.deletedAt)));
  if (!member) throw notFound("Không tìm thấy thành viên.");
  return toMemberSettings(member.settings, member.settingsVersion, member.updatedAt);
}

/**
 * Sửa từng phần cài đặt của tôi trong xóm (tắt thông báo, ghim xóm) (`PATCH /spaces/:spaceId/members/me/settings`).
 * - Kiểm tra optimistic concurrency qua `revision` (409 nếu không khớp).
 * - Giới hạn ghim tối đa 5 xóm cho mỗi user (400 `validation_failed`).
 * - Khắc phục race condition bằng transaction khoá mọi dòng `space_members` của user (`FOR UPDATE OF spaceMembers`).
 * - jsonb `settings` chỉ lưu phần khác giá trị mặc định.
 */
export async function updateMemberSettings(
  deps: Pick<Deps, "db" | "clock">,
  spaceId: string,
  userId: string,
  patch: z.output<typeof UpdateMemberSettingsRequest>,
): Promise<MemberSettings> {
  return await deps.db.transaction(async (tx) => {
    // 1. Khoá mọi dòng space_members của user này để tuần tự hoá và chống race condition ghim quá 5 xóm
    await tx
      .select({ spaceId: spaceMembers.spaceId })
      .from(spaceMembers)
      .where(eq(spaceMembers.userId, userId))
      .orderBy(asc(spaceMembers.spaceId))
      .for("update", { of: spaceMembers });

    // 2. Đọc dòng cài đặt thành viên của xóm cần cập nhật
    const [row] = await tx
      .select({
        settings: spaceMembers.settings,
        settingsVersion: spaceMembers.settingsVersion,
        updatedAt: spaceMembers.updatedAt,
      })
      .from(spaceMembers)
      .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
      .where(
        and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId), isNull(spaces.deletedAt)),
      );

    if (!row) throw notFound("Không tìm thấy thành viên.");

    const currentRev = row.settingsVersion;
    const currentStored = (row.settings ?? {}) as Record<string, unknown>;
    const currentFull = toMemberSettings(currentStored, currentRev, row.updatedAt);

    // Kiểm tra optimistic locking
    if (patch.revision !== undefined && patch.revision !== currentRev) {
      throw conflict("Cài đặt đã bị thay đổi trên thiết bị khác.", {
        current: currentFull,
      });
    }

    const currentPinned = currentStored.pinned === true;
    if (patch.pinned === true && !currentPinned) {
      const [pinnedCount] = await tx
        .select({ n: count() })
        .from(spaceMembers)
        .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
        .where(
          and(
            eq(spaceMembers.userId, userId),
            sql`coalesce((${spaceMembers.settings}->>'pinned')::boolean, false) = true`,
            isNull(spaces.deletedAt),
          ),
        );
      if ((pinnedCount?.n ?? 0) >= 5) {
        throw new AppError("validation_failed", "Chỉ ghim được tối đa 5 xóm.");
      }
    }

    // Tính toán giá trị mới: chỉ lưu phần khác mặc định vào jsonb
    const newMuteSpace = patch.muteSpace !== undefined ? patch.muteSpace : currentStored.muteSpace === true;
    const newMuteSpaceChat =
      patch.muteSpaceChat !== undefined ? patch.muteSpaceChat : currentStored.muteSpaceChat === true;
    const newPinned = patch.pinned !== undefined ? patch.pinned : currentPinned;

    const newJsonb: Record<string, unknown> = {};
    if (newMuteSpace) newJsonb.muteSpace = true;
    if (newMuteSpaceChat) newJsonb.muteSpaceChat = true;
    if (newPinned) newJsonb.pinned = true;

    const newRev = currentRev + 1;
    const now = deps.clock.now();

    const [updated] = await tx
      .update(spaceMembers)
      .set({
        settings: newJsonb,
        settingsVersion: newRev,
        updatedAt: now,
      })
      .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))
      .returning({
        settings: spaceMembers.settings,
        settingsVersion: spaceMembers.settingsVersion,
        updatedAt: spaceMembers.updatedAt,
      });

    if (!updated) throw notFound("Không tìm thấy thành viên.");
    return toMemberSettings(updated.settings, updated.settingsVersion, updated.updatedAt);
  });
}

/**
 * Xem một xóm. Xóm `public`/`unlisted`: ai cũng xem được; `private`: chỉ thành viên, người khác nhận `not_found` để không lộ xóm có tồn tại.
 */
async function onlineMemberCount(
  deps: Pick<Deps, "db" | "presenceStore">,
  spaceId: string,
  viewerId: string,
): Promise<number> {
  const members = await deps.db
    .select({
      userId: spaceMembers.userId,
      audience: sql<string | null>`${userSettings.settings} #>> '{privacy,presenceVisibleTo}'`,
    })
    .from(spaceMembers)
    .leftJoin(userSettings, eq(userSettings.userId, spaceMembers.userId))
    .where(eq(spaceMembers.spaceId, spaceId));
  const friends = new Set((await listFriendMemberships(deps.db, viewerId)).map(({ user }) => user.id));
  const visible = members.filter(
    ({ userId, audience }) =>
      userId === viewerId ||
      canSeePresence({
        visibleTo: audience ?? DEFAULT_PRESENCE_AUDIENCE,
        isFriend: friends.has(userId),
        sharesSpace: true,
      }),
  );
  const records = await deps.presenceStore.getMany(
    spaceId,
    visible.map((member) => member.userId),
  );
  return [...records.values()].filter((record) => record.state !== "offline").length;
}

export async function getSpace(
  deps: Pick<Deps, "db" | "clock"> & Partial<Pick<Deps, "presenceStore">>,
  spaceId: string,
  viewerId: string | null,
): Promise<Space> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  const role = viewerId ? await getRole(deps, spaceId, viewerId) : null;
  if (space.visibility === "private" && !role) throw notFound("Không tìm thấy xóm.");
  const view = await toSpace(deps, space, role);
  const { db, presenceStore } = deps;
  if (!viewerId || !role || !presenceStore) return view;
  return { ...view, onlineCount: await onlineMemberCount({ db, presenceStore }, spaceId, viewerId) };
}
