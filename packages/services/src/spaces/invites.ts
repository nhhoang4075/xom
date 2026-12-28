import type { Role } from "@xom/core/rules";
import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { CreateInviteRequest, Invite, InvitePreview, Member } from "@xom/protocol";
import { and, count, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, gone, notFound } from "#src/shared/errors.ts";
import { addSeconds } from "#src/shared/time.ts";
import { cancelPendingJoinRequests, publishJoinResolved } from "#src/spaces/join-request-ending.ts";
import { loadMember, toMember } from "#src/spaces/members.ts";
import { findSpace, memberCount, requireMember } from "#src/spaces/spaces.ts";
import { maxMembersOf } from "#src/spaces/templates.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { spaceInvites, spaceMembers, spaceBans, users } = schema;
type InviteRow = typeof spaceInvites.$inferSelect;

function toInvite(deps: Pick<Deps, "config">, i: InviteRow, creator: typeof users.$inferSelect): Invite {
  return {
    inviteId: i.id,
    code: i.code,
    url: new URL(`/invite/${i.code}`, deps.config.webOrigin).toString(),
    role: i.role as Exclude<Role, "owner">,
    maxUses: i.maxUses,
    useCount: i.useCount,
    expiresAt: i.expiresAt?.toISOString() ?? null,
    createdBy: toUserSummary(creator),
    createdAt: i.createdAt.toISOString(),
  };
}

/**
 * Tạo lời mời vào xóm (mã ngẫu nhiên 9 byte, vai trò, số lượt và hạn tuỳ chọn).
 * Cần quyền `member.invite`; mời với vai trò `admin` còn phải qua luật `member.set_role` (chỉ chủ xóm). Thiếu quyền thì `forbidden`.
 */
export async function createInvite(
  deps: Pick<Deps, "db" | "ids" | "clock" | "config">,
  actorId: string,
  spaceId: string,
  input: z.output<typeof CreateInviteRequest>,
): Promise<Invite> {
  const { role: actorRole } = await requireMember(deps, spaceId, actorId);
  if (!can(actorRole, "member.invite")) throw forbidden("Bạn không tạo được lời mời.");
  // handing out admin is a role change: the same rule as member.set_role
  if (input.role === "admin" && !can(actorRole, "member.set_role", { targetRole: "guest", newRole: "admin" }))
    throw forbidden("Chỉ chủ xóm mới mời được quản lý.");
  const [creator] = await deps.db.select().from(users).where(eq(users.id, actorId)).limit(1);
  if (!creator) throw notFound();
  const [row] = await deps.db
    .insert(spaceInvites)
    .values({
      id: deps.ids.uuid(),
      spaceId,
      code: deps.ids.token(9),
      role: input.role,
      createdBy: actorId,
      maxUses: input.maxUses,
      expiresAt:
        input.expiresInHours === null ? null : addSeconds(deps.clock.now(), input.expiresInHours * 3600),
    })
    .returning();
  if (!row) throw new Error("invite insert failed");
  return toInvite(deps, row, creator);
}

/**
 * Liệt kê lời mời còn hiệu lực (chưa thu hồi, chưa hết hạn, chưa hết lượt) của xóm.
 * Chỉ người có quyền `space.update` (chủ xóm, quản trị viên) xem được, không thì `forbidden`.
 */
export async function listInvites(
  deps: Pick<Deps, "db" | "clock" | "config">,
  actorId: string,
  spaceId: string,
): Promise<{ items: Invite[] }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "space.update")) throw forbidden("Chỉ chủ xóm và quản trị viên xem được lời mời.");
  const now = deps.clock.now();
  const rows = await deps.db
    .select({ invite: spaceInvites, creator: users })
    .from(spaceInvites)
    .innerJoin(users, eq(users.id, spaceInvites.createdBy))
    .where(and(eq(spaceInvites.spaceId, spaceId), isNull(spaceInvites.revokedAt)));
  return {
    items: rows
      .filter(
        ({ invite: i }) =>
          (!i.expiresAt || i.expiresAt > now) && (i.maxUses === null || i.useCount < i.maxUses),
      )
      .map(({ invite, creator }) => toInvite(deps, invite, creator)),
  };
}

/**
 * Thu hồi lời mời (đặt `revokedAt`). Cần quyền `space.update`; lời mời không thuộc xóm này thì `not_found`.
 */
export async function revokeInvite(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  spaceId: string,
  inviteId: string,
) {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "space.update")) throw forbidden("Chỉ chủ xóm và quản trị viên thu hồi được lời mời.");
  const rows = await deps.db
    .update(spaceInvites)
    .set({ revokedAt: deps.clock.now() })
    .where(and(eq(spaceInvites.id, inviteId), eq(spaceInvites.spaceId, spaceId)))
    .returning({ id: spaceInvites.id });
  if (rows.length === 0) throw notFound("Không tìm thấy lời mời.");
}

function inviteUsable(i: InviteRow, now: Date): boolean {
  return (
    !i.revokedAt && (!i.expiresAt || i.expiresAt > now) && (i.maxUses === null || i.useCount < i.maxUses)
  );
}

/**
 * Xem trước lời mời theo mã cho người chưa vào xóm (tên xóm, số thành viên, vai trò) kèm cờ `valid`.
 * Không cần đăng nhập thành viên; mã hoặc xóm không có thì `not_found`.
 */
export async function previewInvite(deps: Pick<Deps, "db" | "clock">, code: string): Promise<InvitePreview> {
  const [i] = await deps.db.select().from(spaceInvites).where(eq(spaceInvites.code, code)).limit(1);
  if (!i) throw notFound("Không tìm thấy lời mời.");
  const space = await findSpace(deps, i.spaceId);
  if (!space) throw notFound("Không tìm thấy lời mời.");
  return {
    spaceId: space.id,
    spaceName: space.name,
    photoKey: space.photoKey,
    memberCount: await memberCount(deps, space.id),
    role: i.role,
    valid: inviteUsable(i, deps.clock.now()),
  };
}

/**
 * Nhận lời mời: biến user thành thành viên của xóm và tăng `useCount`, trong một transaction khoá dòng lời mời (`FOR UPDATE`) để nhiều người nhận cùng lúc không vượt `maxUses`.
 * Đã là thành viên thì trả luôn dòng của họ, không tốn lượt. Lỗi: mã/xóm không có `not_found`; bị cấm (`space_bans`) `forbidden`; thu hồi, hết hạn hoặc hết lượt `gone`.
 */
export async function acceptInvite(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  code: string,
): Promise<Member> {
  const now = deps.clock.now();
  const { spaceId, cancelled } = await deps.db.transaction(async (tx) => {
    // lock the invite row so concurrent accepts cannot exceed max_uses
    const [i] = await tx
      .select()
      .from(spaceInvites)
      .where(eq(spaceInvites.code, code))
      .for("update")
      .limit(1);
    if (!i) throw notFound("Không tìm thấy lời mời.");
    const [space] = await tx
      .select({ templateKey: schema.spaces.templateKey })
      .from(schema.spaces)
      .where(and(eq(schema.spaces.id, i.spaceId), isNull(schema.spaces.deletedAt)))
      .for("update");
    if (!space) throw notFound("Không tìm thấy lời mời.");
    const [ban] = await tx
      .select({ userId: spaceBans.userId })
      .from(spaceBans)
      .where(and(eq(spaceBans.spaceId, i.spaceId), eq(spaceBans.userId, userId)))
      .limit(1);
    if (ban) throw forbidden("Bạn đã bị cấm khỏi xóm này.");
    const [existing] = await tx
      .select({ role: spaceMembers.role })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, i.spaceId), eq(spaceMembers.userId, userId)))
      .limit(1);
    if (existing) return { spaceId: i.spaceId, cancelled: [] };
    if (!inviteUsable(i, now)) throw gone("Lời mời đã hết hạn, bị thu hồi hoặc hết lượt dùng.");
    const [total] = await tx
      .select({ value: count() })
      .from(spaceMembers)
      .where(eq(spaceMembers.spaceId, i.spaceId));
    if ((total?.value ?? 0) >= maxMembersOf(space.templateKey))
      throw new AppError("quota_exceeded", "Xóm đã đủ số thành viên tối đa.");
    await tx.insert(spaceMembers).values({ spaceId: i.spaceId, userId, role: i.role, inviteId: i.id });
    await tx
      .update(spaceInvites)
      .set({ useCount: sql`${spaceInvites.useCount} + 1` })
      .where(eq(spaceInvites.id, i.id));
    return {
      spaceId: i.spaceId,
      cancelled: await cancelPendingJoinRequests({ db: tx, clock: deps.clock }, i.spaceId, userId),
    };
  });
  await publishJoinResolved(deps, cancelled);
  const m = await loadMember(deps, spaceId, userId);
  if (!m) throw notFound();
  return toMember(m);
}
