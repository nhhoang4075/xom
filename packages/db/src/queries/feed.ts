import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import type { DbOrTx } from "#src/client.ts";
import { follows, posts, spaceMembers, spaces } from "#src/schema/index.ts";

/** Opaque cursor = base64url("<created_at ISO>|<id>") of the last post of the previous page. */
export function encodeCursor(p: { createdAt: Date; id: string }): string {
  return Buffer.from(`${p.createdAt.toISOString()}|${p.id}`).toString("base64url");
}
export function decodeCursor(c: string): { createdAt: Date; id: string } {
  const [iso, id] = Buffer.from(c, "base64url").toString().split("|");
  const createdAt = new Date(iso ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) throw new Error("bad cursor");
  return { createdAt, id };
}

/**
 * Who may read a post (besides its author), as SQL for viewer `userId`:
 * - in a space: 'public' if the space is not private (now), otherwise members only;
 * - personal: 'public' and 'followers' if the viewer follows the author, 'friends' if they follow each other.
 * The feed only reaches posts of followed authors/spaces; single-post reads also allow 'public' to anyone.
 */
export function canReadPost(userId: string) {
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

/**
 * Feed: my posts + posts of users I follow + posts in spaces I am a member of or follow, newest first,
 * filtered by `canReadPost`.
 * Keyset pagination on (created_at, id); uses posts_author_time_idx / posts_space_time_idx.
 * (Redis feed:{userId} caches the first page; this is the source of truth.)
 */
export async function feedPage(
  db: DbOrTx,
  userId: string,
  opts: { cursor?: string | null; limit?: number } = {},
) {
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
  const after = opts.cursor ? decodeCursor(opts.cursor) : null;

  const rows = await db
    .select()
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
        canReadPost(userId),
        after
          ? sql`(${posts.createdAt}, ${posts.id}) < (${after.createdAt.toISOString()}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(posts.createdAt), desc(posts.id))
    .limit(limit + 1);

  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return { posts: page, nextCursor: rows.length > limit && last ? encodeCursor(last) : null };
}
