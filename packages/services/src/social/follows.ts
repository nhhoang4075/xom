import { schema } from "@xom/db";
import type { UserSummary } from "@xom/protocol";
import { and, desc, eq, isNull, or, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { getUserById, toUserSummary } from "#src/users/profile.ts";

const { follows, users } = schema;

export async function areFriends(
  deps: Pick<Deps, "db">,
  firstUserId: string,
  secondUserId: string,
): Promise<boolean> {
  if (firstUserId === secondUserId) return false;
  const rows = await deps.db
    .select({ followerId: follows.followerId, targetUserId: follows.targetUserId })
    .from(follows)
    .where(
      and(
        eq(follows.targetKind, "user"),
        or(
          and(eq(follows.followerId, firstUserId), eq(follows.targetUserId, secondUserId)),
          and(eq(follows.followerId, secondUserId), eq(follows.targetUserId, firstUserId)),
        ),
      ),
    )
    .limit(2);
  return (
    rows.some((row) => row.followerId === firstUserId && row.targetUserId === secondUserId) &&
    rows.some((row) => row.followerId === secondUserId && row.targetUserId === firstUserId)
  );
}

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

export async function listFollowers(
  deps: Pick<Deps, "db" | "config">,
  targetUserId: string,
  opts: { cursor?: string; limit: number },
): Promise<{ items: UserSummary[]; nextCursor: string | null }> {
  const targetUser = await getUserById(deps, targetUserId);
  if (!targetUser || targetUser.deletedAt) {
    throw notFound("Không tìm thấy người dùng.");
  }

  const after = opts.cursor ? await decodeCursor(deps.config.cursorSecret, "followers", opts.cursor) : null;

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
  const nextCursor =
    rows.length > opts.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "followers", {
          sortKey: last.createdAtRaw,
          id: last.user.id,
        })
      : null;

  return { items: pageRows.map((r) => toUserSummary(r.user)), nextCursor };
}

export async function listFollowing(
  deps: Pick<Deps, "db" | "config">,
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

  const after = opts.cursor ? await decodeCursor(deps.config.cursorSecret, "following", opts.cursor) : null;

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
  const nextCursor =
    rows.length > opts.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "following", {
          sortKey: last.createdAtRaw,
          id: last.user.id,
        })
      : null;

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
