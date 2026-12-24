import { type DbOrTx, schema } from "@xom/db";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { ServiceConfig } from "#src/shared/deps.ts";

const { follows, posts, spaceMembers, spaces } = schema;

export function readablePostCondition(userId: string) {
  const isMember = sql`EXISTS (SELECT 1 FROM ${spaceMembers} m WHERE m.space_id = ${posts.spaceId} AND m.user_id = ${userId})`;
  const followsAuthor = sql`EXISTS (SELECT 1 FROM ${follows} f WHERE f.follower_id = ${userId} AND f.target_kind = 'user' AND f.target_user_id = ${posts.authorId})`;
  const authorFollowsMe = sql`EXISTS (SELECT 1 FROM ${follows} f WHERE f.follower_id = ${posts.authorId} AND f.target_kind = 'user' AND f.target_user_id = ${userId})`;
  const spaceOpen = sql`EXISTS (SELECT 1 FROM ${spaces} sp WHERE sp.id = ${posts.spaceId} AND sp.deleted_at IS NULL AND sp.visibility <> 'private')`;
  return or(
    eq(posts.authorId, userId),
    sql`(${posts.spaceId} IS NOT NULL AND ((${posts.audience} = 'public' AND ${spaceOpen}) OR ${isMember}))`,
    sql`(${posts.spaceId} IS NULL AND (${posts.audience} = 'public'
      OR (${posts.audience} = 'followers' AND ${followsAuthor})
      OR (${posts.audience} = 'friends' AND ${followsAuthor} AND ${authorFollowsMe})))`,
  );
}

export function visiblePostCondition(viewerId: string | null) {
  if (viewerId) return readablePostCondition(viewerId);
  return sql`(${posts.audience} = 'public' AND (${posts.spaceId} IS NULL OR EXISTS (
    SELECT 1 FROM ${spaces} sp WHERE sp.id = ${posts.spaceId} AND sp.deleted_at IS NULL AND sp.visibility <> 'private')))`;
}

export async function feedPage(
  deps: { db: DbOrTx; config: Pick<ServiceConfig, "cursorSecret"> },
  userId: string,
  opts: { cursor?: string | null; limit?: number } = {},
) {
  const { db, config } = deps;
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 50);
  const followedUsers = db
    .select({ id: follows.targetUserId })
    .from(follows)
    .where(and(eq(follows.followerId, userId), eq(follows.targetKind, "user")));
  const followedSpaces = db
    .select({ id: follows.targetSpaceId })
    .from(follows)
    .where(and(eq(follows.followerId, userId), eq(follows.targetKind, "space")));
  const memberSpaces = db
    .select({ id: spaceMembers.spaceId })
    .from(spaceMembers)
    .where(eq(spaceMembers.userId, userId));
  const after = opts.cursor ? await decodeCursor(config.cursorSecret, "feed", opts.cursor) : null;

  const rows = await db
    .select({
      post: posts,
      createdAtRaw: sql<string>`${posts.createdAt}::text`,
    })
    .from(posts)
    .where(
      and(
        isNull(posts.deletedAt),
        or(
          eq(posts.authorId, userId),
          inArray(posts.authorId, followedUsers),
          inArray(posts.spaceId, memberSpaces),
          inArray(posts.spaceId, followedSpaces),
        ),
        readablePostCondition(userId),
        after
          ? sql`(${posts.createdAt}, ${posts.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    posts: page.map((r) => r.post),
    nextCursor:
      rows.length > limit && last
        ? await encodeCursor(config.cursorSecret, "feed", {
            sortKey: last.createdAtRaw,
            id: last.post.id,
          })
        : null,
  };
}
