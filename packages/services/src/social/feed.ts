/** Bảng tin (Feed): đọc `posts` của người/xóm đã theo dõi, lọc quyền đọc ngay trong SQL. */
import { type DbOrTx, schema } from "@xom/db";
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";

const { follows, posts, spaceMembers, spaces } = schema;

/** Mã hoá cursor phân trang bảng tin: base64url của `<created_at ISO>|<id>` của bài cuối trang trước. */
export function encodeCursor(p: { createdAt: Date; id: string }): string {
  return Buffer.from(`${p.createdAt.toISOString()}|${p.id}`).toString("base64url");
}
/**
 * Giải mã cursor của {@link encodeCursor} thành `createdAt` và `id`; chuỗi hỏng thì ném `Error("bad cursor")`.
 */
export function decodeCursor(c: string): { createdAt: Date; id: string } {
  const [iso, id] = Buffer.from(c, "base64url").toString().split("|");
  const createdAt = new Date(iso ?? "");
  if (!id || Number.isNaN(createdAt.getTime())) throw new Error("bad cursor");
  return { createdAt, id };
}

/**
 * Điều kiện SQL: người xem `userId` có đọc được một bài không. Cùng nghĩa với `canReadPost` của `@xom/core/rules` (spec/02, bảng đối tượng đọc); phải lọc trong SQL nên không gọi hàm core từng dòng, và test `feed.test.ts` kiểm hai bản cho cùng kết quả.
 * - tác giả luôn đọc được bài của mình
 * - bài trong xóm: `public` nếu xóm không `private` (tính lúc đọc; xóm đã xoá coi như đóng), nếu không chỉ thành viên
 * - bài cá nhân: `public`; `followers` nếu người xem theo dõi tác giả; `friends` nếu theo dõi nhau
 * Bảng tin chỉ chạm tới bài của người/xóm đã theo dõi; đọc một bài riêng lẻ còn cho phép `public` với mọi người.
 */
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

/**
 * Một trang bảng tin (Feed): bài của tôi + bài của người tôi theo dõi + bài trong xóm tôi là thành viên hoặc theo dõi, mới nhất trước, lọc qua {@link readablePostCondition}.
 * Phân trang keyset theo `(created_at, id)`, `limit` kẹp trong 1-50 (mặc định 20). Trả `posts` và `nextCursor` (null nếu hết). Nguồn sự thật; Redis `feed:{userId}` chỉ cache trang đầu.
 */
export async function feedPage(
  deps: { db: DbOrTx },
  userId: string,
  opts: { cursor?: string | null; limit?: number } = {},
) {
  const { db } = deps;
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
        readablePostCondition(userId),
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
