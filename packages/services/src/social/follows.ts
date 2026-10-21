import { schema } from "@xom/db";
import type { UserSummary } from "@xom/protocol";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { getUserById, toUserSummary } from "#src/users/profile.ts";

const { follows, users } = schema;

// TODO(spec/05 §4, #65): chuyển sang helper cursor HMAC dùng chung từ Issue #65 sau khi merge.
function encodeCursor(sortKey: string, id: string): string {
  return Buffer.from(JSON.stringify([sortKey, id]), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { sortKey: string; id: string } | null {
  try {
    const raw = Buffer.from(cursor, "base64url").toString("utf8");
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && typeof parsed[0] === "string" && typeof parsed[1] === "string") {
      return { sortKey: parsed[0], id: parsed[1] };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Theo dõi một user hoặc space (`POST /follows`).
 * - `targetKind = "space"` chưa hỗ trợ -> ném `validation_failed` kèm thông báo "Chưa hỗ trợ."
 * - Tự theo dõi chính mình -> ném `validation_failed` kèm thông báo "Không thể tự theo dõi chính mình."
 * - Target user không tồn tại hoặc đã bị xoá mềm -> ném `not_found`.
 * - Dùng INSERT ... ON CONFLICT DO NOTHING để idempotent. Gọi lại khi đã theo dõi vẫn thành công (204).
 */
export async function follow(
  deps: Pick<Deps, "db">,
  followerId: string,
  targetKind: "user" | "space",
  targetId: string,
): Promise<void> {
  if (targetKind === "space") {
    throw new AppError("validation_failed", "Chưa hỗ trợ.");
  }
  if (targetId === followerId) {
    throw new AppError("validation_failed", "Không thể tự theo dõi chính mình.");
  }
  const targetUser = await getUserById(deps, targetId);
  if (!targetUser || targetUser.deletedAt) {
    throw notFound("Không tìm thấy người dùng.");
  }

  await deps.db
    .insert(follows)
    .values({
      followerId,
      targetKind: "user",
      targetUserId: targetId,
    })
    .onConflictDoNothing();
}

/**
 * Bỏ theo dõi (`DELETE /follows`).
 * - `targetKind = "space"` chưa hỗ trợ -> ném `validation_failed` kèm thông báo "Chưa hỗ trợ."
 * - Xoá dòng follow nếu có. Nếu chưa theo dõi vẫn thành công (204).
 */
export async function unfollow(
  deps: Pick<Deps, "db">,
  followerId: string,
  targetKind: "user" | "space",
  targetId: string,
): Promise<void> {
  if (targetKind === "space") {
    throw new AppError("validation_failed", "Chưa hỗ trợ.");
  }

  await deps.db
    .delete(follows)
    .where(
      and(
        eq(follows.followerId, followerId),
        eq(follows.targetKind, "user"),
        eq(follows.targetUserId, targetId),
      ),
    );
}

/**
 * Danh sách người theo dõi user (`GET /users/:userId/followers`), mới nhất trước, phân trang bằng cursor.
 * User đã xoá mềm không hiện trong danh sách.
 */
export async function listFollowers(
  deps: Pick<Deps, "db">,
  targetUserId: string,
  opts: { cursor?: string; limit: number },
): Promise<{ items: UserSummary[]; nextCursor: string | null }> {
  const targetUser = await getUserById(deps, targetUserId);
  if (!targetUser || targetUser.deletedAt) {
    throw notFound("Không tìm thấy người dùng.");
  }

  let after: { sortKey: string; id: string } | null = null;
  if (opts.cursor) {
    after = decodeCursor(opts.cursor);
    if (!after) {
      throw new AppError("bad_request", "Cursor không hợp lệ.");
    }
  }

  const rows = await deps.db
    .select({
      user: users,
      createdAt: follows.createdAt,
      createdAtRaw: sql<string>`${follows.createdAt}::text`,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.followerId))
    .where(
      and(
        eq(follows.targetKind, "user"),
        eq(follows.targetUserId, targetUserId),
        isNull(users.deletedAt),
        after
          ? sql`(${follows.createdAt}, ${follows.followerId}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(follows.createdAt), desc(follows.followerId))
    .limit(opts.limit + 1);

  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  const nextCursor = rows.length > opts.limit && last ? encodeCursor(last.createdAtRaw, last.user.id) : null;

  return { items: pageRows.map((r) => toUserSummary(r.user)), nextCursor };
}

/**
 * Danh sách đích mà user đang theo dõi (`GET /users/:userId/following`), mới nhất trước, phân trang bằng cursor.
 * User đã xoá mềm không hiện trong danh sách.
 * Trả kèm `handle` khi targetKind là `user` theo quyết định #84.
 */
export async function listFollowing(
  deps: Pick<Deps, "db">,
  followerId: string,
  opts: { cursor?: string; limit: number },
): Promise<{
  items: {
    targetKind: "user" | "space";
    targetId: string;
    name: string;
    handle: string | null;
    photoKey: string | null;
  }[];
  nextCursor: string | null;
}> {
  const user = await getUserById(deps, followerId);
  if (!user || user.deletedAt) {
    throw notFound("Không tìm thấy người dùng.");
  }

  let after: { sortKey: string; id: string } | null = null;
  if (opts.cursor) {
    after = decodeCursor(opts.cursor);
    if (!after) {
      throw new AppError("bad_request", "Cursor không hợp lệ.");
    }
  }

  const rows = await deps.db
    .select({
      user: users,
      createdAt: follows.createdAt,
      createdAtRaw: sql<string>`${follows.createdAt}::text`,
    })
    .from(follows)
    .innerJoin(users, eq(users.id, follows.targetUserId))
    .where(
      and(
        eq(follows.targetKind, "user"),
        eq(follows.followerId, followerId),
        isNull(users.deletedAt),
        after
          ? sql`(${follows.createdAt}, ${follows.targetUserId}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(follows.createdAt), desc(follows.targetUserId))
    .limit(opts.limit + 1);

  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  const nextCursor = rows.length > opts.limit && last ? encodeCursor(last.createdAtRaw, last.user.id) : null;

  return {
    items: pageRows.map((r) => ({
      targetKind: "user" as const,
      targetId: r.user.id,
      name: r.user.displayName,
      handle: r.user.handle,
      photoKey: r.user.photoKey,
    })),
    nextCursor,
  };
}
