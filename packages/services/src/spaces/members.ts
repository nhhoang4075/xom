import type { Role } from "@xom/core/rules";
import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { Member } from "@xom/protocol";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, notFound } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { spaceMembers, users } = schema;

/** `aud` của cursor danh sách thành viên (JWT do `TokenSigner` ký): khác AccessToken nên không dùng thay nhau được. Cursor theo spec/05 §4 làm ở #65. */
const MEMBER_CURSOR_AUDIENCE = "xom:cursor";

type MemberRow = { user: typeof users.$inferSelect; role: Role; joinedAt: Date };

/**
 * Đổi dòng thành viên (user + vai trò + ngày vào) thành DTO `Member`. `lastSeenAt` luôn null vì presence nằm ở world.
 */
export const toMember = (r: MemberRow): Member => ({
  user: toUserSummary(r.user),
  role: r.role,
  joinedAt: r.joinedAt.toISOString(),
  lastSeenAt: null,
});

/** Đọc một thành viên của xóm (kèm hồ sơ user), hoặc `null` nếu không phải thành viên. */
async function loadMember(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userId: string,
): Promise<MemberRow | null> {
  const [r] = await deps.db
    .select({ user: users, role: spaceMembers.role, joinedAt: spaceMembers.createdAt })
    .from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, userId)))
    .limit(1);
  return r ?? null;
}

export { loadMember };

/**
 * Liệt kê thành viên của xóm, cũ nhất trước, phân trang bằng cursor.
 * Cursor là `(joinedAt, userId)` ký bằng `TokenSigner` để client không giả được (hạn 1 giờ); cursor sai thì `bad_request`. Người gọi phải là thành viên.
 */
export async function listMembers(
  deps: Pick<Deps, "db" | "signer">,
  actorId: string,
  spaceId: string,
  opts: { role?: Role | undefined; cursor?: string | undefined; limit: number },
): Promise<{ items: Member[]; nextCursor: string | null }> {
  await requireMember(deps, spaceId, actorId);
  // the cursor carries the timestamp as Postgres text: a JS Date would drop microseconds and repeat rows
  let after: { at: string; id: string } | null = null;
  if (opts.cursor) {
    const checked = await deps.signer.verify(opts.cursor, MEMBER_CURSOR_AUDIENCE);
    const c = checked.ok ? checked.claims : null;
    if (!c || typeof c.at !== "string" || typeof c.id !== "string")
      throw new AppError("bad_request", "Cursor không hợp lệ.");
    after = { at: c.at, id: c.id };
  }
  const rows = await deps.db
    .select({
      user: users,
      role: spaceMembers.role,
      joinedAt: spaceMembers.createdAt,
      joinedAtRaw: sql<string>`${spaceMembers.createdAt}::text`,
    })
    .from(spaceMembers)
    .innerJoin(users, eq(users.id, spaceMembers.userId))
    .where(
      and(
        eq(spaceMembers.spaceId, spaceId),
        opts.role ? eq(spaceMembers.role, opts.role) : undefined,
        after
          ? sql`(${spaceMembers.createdAt}, ${spaceMembers.userId}) > (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(asc(spaceMembers.createdAt), asc(spaceMembers.userId))
    .limit(opts.limit + 1);
  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > opts.limit && last
      ? await deps.signer.sign(
          { at: last.joinedAtRaw, id: last.user.id },
          { audience: MEMBER_CURSOR_AUDIENCE, ttlSeconds: 3600 },
        )
      : null;
  return { items: pageRows.map(toMember), nextCursor };
}

/**
 * Đổi vai trò của một thành viên (không đổi thành `owner`).
 * Kiểm tra quyền `member.set_role` theo vai trò người gọi và vai trò hiện tại/mới của đích; thiếu quyền thì `forbidden`, đích không có thì `not_found`.
 */
export async function updateMemberRole(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  targetId: string,
  newRole: Exclude<Role, "owner">,
): Promise<Member> {
  const { role: actorRole } = await requireMember(deps, spaceId, actorId);
  const target = await loadMember(deps, spaceId, targetId);
  if (!target) throw notFound("Không tìm thấy thành viên.");
  if (!can(actorRole, "member.set_role", { targetRole: target.role, newRole }))
    throw forbidden("Bạn không đổi được vai trò này.");
  await deps.db
    .update(spaceMembers)
    .set({ role: newRole })
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetId)));
  const updated = await loadMember(deps, spaceId, targetId);
  if (!updated) throw notFound("Không tìm thấy thành viên.");
  return toMember(updated);
}

/**
 * Rời xóm (đích là chính mình) hoặc mời ra (đích là người khác, cần quyền `member.kick`).
 * Chủ xóm không rời được: phải chuyển quyền trước (`conflict`). Đích không có thì `not_found`; thiếu quyền thì `forbidden`. Không cấm vào lại (cấm là `space_bans`).
 */
export async function removeMember(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  targetId: string,
): Promise<void> {
  const { role: actorRole } = await requireMember(deps, spaceId, actorId);
  if (targetId === actorId) {
    if (actorRole === "owner") throw conflict("Chủ xóm không rời được. Hãy chuyển quyền chủ xóm trước.");
  } else {
    const target = await loadMember(deps, spaceId, targetId);
    if (!target) throw notFound("Không tìm thấy thành viên.");
    if (!can(actorRole, "member.kick", { targetRole: target.role }))
      throw forbidden("Bạn không mời được người này ra khỏi xóm.");
  }
  await deps.db
    .delete(spaceMembers)
    .where(and(eq(spaceMembers.spaceId, spaceId), eq(spaceMembers.userId, targetId)));
}
