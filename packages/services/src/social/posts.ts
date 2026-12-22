import { schema } from "@xom/db";
import type { CreatePostRequest, Post, UpdatePostRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, count, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { feedPage, readablePostCondition } from "#src/social/feed.ts";
import { findSpace, getRole, requireMember } from "#src/spaces/spaces.ts";
import { getUserById, toUserSummary } from "#src/users/profile.ts";

const { comments, posts, reactions, spaces, users } = schema;

type PostRow = typeof posts.$inferSelect;
type PageQuery = { cursor?: string; limit?: number };
type PostPage = { items: Post[]; nextCursor: string | null };

const invalid = (message: string) => new AppError("validation_failed", message);

function visibleTo(viewerId: string | null): SQL | undefined {
  if (viewerId) return readablePostCondition(viewerId);
  return sql`(${posts.audience} = 'public' AND (${posts.spaceId} IS NULL OR EXISTS (
    SELECT 1 FROM ${spaces} sp WHERE sp.id = ${posts.spaceId} AND sp.deleted_at IS NULL AND sp.visibility <> 'private')))`;
}

async function toPosts(deps: Pick<Deps, "db">, rows: PostRow[], viewerId: string | null): Promise<Post[]> {
  if (rows.length === 0) return [];
  const postIds = rows.map((row) => row.id);
  const authors = await deps.db
    .select()
    .from(users)
    .where(inArray(users.id, [...new Set(rows.map((row) => row.authorId))]));
  const commentCounts = await deps.db
    .select({ postId: comments.postId, total: count() })
    .from(comments)
    .where(and(inArray(comments.postId, postIds), isNull(comments.deletedAt)))
    .groupBy(comments.postId);
  const reactionRows = await deps.db
    .select({ postId: reactions.postId, emoji: reactions.emoji, userId: reactions.userId })
    .from(reactions)
    .where(inArray(reactions.postId, postIds));

  const authorById = new Map(authors.map((author) => [author.id, author]));
  const commentsByPost = new Map(commentCounts.map((row) => [row.postId, row.total]));
  return rows.map((row) => {
    const author = authorById.get(row.authorId);
    if (!author) throw new AppError("internal", "Bài đăng không có tác giả.");
    const counts = new Map<string, { count: number; mine: boolean }>();
    for (const reaction of reactionRows) {
      if (reaction.postId !== row.id) continue;
      const entry = counts.get(reaction.emoji) ?? { count: 0, mine: false };
      entry.count += 1;
      entry.mine ||= reaction.userId === viewerId;
      counts.set(reaction.emoji, entry);
    }
    return {
      postId: row.id,
      kind: row.kind,
      author: toUserSummary(author),
      spaceId: row.spaceId,
      audience: row.audience,
      text: row.body,
      photoKeys: row.media.map((photo) => photo.photoKey),
      recapSource:
        row.recapRefKind && row.recapRefId
          ? { kind: row.recapRefKind as "gathering" | "meetup" | "focus_session", id: row.recapRefId }
          : null,
      commentCount: commentsByPost.get(row.id) ?? 0,
      reactions: [...counts].map(([emoji, entry]) => ({ emoji, ...entry })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

async function toPost(deps: Pick<Deps, "db">, row: PostRow, viewerId: string | null): Promise<Post> {
  const [post] = await toPosts(deps, [row], viewerId);
  if (!post) throw new AppError("internal", "Không dựng được bài đăng.");
  return post;
}

async function requireWriter(deps: Pick<Deps, "db">, spaceId: string, userId: string) {
  const { role } = await requireMember(deps, spaceId, userId);
  if (role === "guest") throw forbidden("Chỉ thành viên mới đăng bài trong xóm được.");
}

async function audienceFor(
  deps: Pick<Deps, "db">,
  spaceId: string | null,
  requested: PostRow["audience"] | undefined,
): Promise<PostRow["audience"]> {
  if (spaceId === null) {
    const audience = requested ?? "followers";
    if (audience === "members") throw invalid("Bài cá nhân không đăng riêng cho thành viên xóm được.");
    return audience;
  }
  const audience = requested ?? "members";
  if (audience !== "members" && audience !== "public") {
    throw invalid("Bài trong xóm chỉ dành cho thành viên hoặc công khai.");
  }
  if (audience === "public" && (await findSpace(deps, spaceId))?.visibility === "private") {
    throw invalid("Xóm riêng tư không đăng bài công khai được.");
  }
  return audience;
}

export async function createPost(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  authorId: string,
  input: z.output<typeof CreatePostRequest>,
): Promise<Post> {
  // TODO(spec/06 §6): accept photos once the contract has an upload for post photos (#498)
  if (input.photoKeys.length > 0) throw invalid("Chưa đăng được ảnh.");
  // TODO(spec/01 F-SOC-05): recap posts
  if (input.recapSource) throw invalid("Chưa đăng được recap.");

  const spaceId = input.spaceId ?? null;
  if (spaceId !== null) await requireWriter(deps, spaceId, authorId);
  const audience = await audienceFor(deps, spaceId, input.audience);
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(posts)
    .values({ authorId, spaceId, audience, body: input.text, createdAt: now, updatedAt: now })
    .returning();
  if (!row) throw new AppError("internal", "Không thể đăng bài.");
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "post.created",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId,
    data: { postId: row.id, authorId, kind: row.kind },
  });
  return toPost(deps, row, authorId);
}

async function findPost(deps: Pick<Deps, "db">, viewerId: string | null, postId: string): Promise<PostRow> {
  const [row] = await deps.db
    .select()
    .from(posts)
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt), visibleTo(viewerId)))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy bài đăng.");
  return row;
}

export async function getPost(
  deps: Pick<Deps, "db">,
  viewerId: string | null,
  postId: string,
): Promise<Post> {
  return toPost(deps, await findPost(deps, viewerId, postId), viewerId);
}

export async function updatePost(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  postId: string,
  input: z.output<typeof UpdatePostRequest>,
): Promise<Post> {
  const row = await findPost(deps, actorId, postId);
  if (row.authorId !== actorId) throw forbidden("Chỉ người đăng mới sửa được bài.");
  if (row.spaceId !== null) await requireWriter(deps, row.spaceId, actorId);
  if (input.photoKeys && input.photoKeys.length > 0) throw invalid("Chưa đăng được ảnh.");
  const audience = input.audience ? await audienceFor(deps, row.spaceId, input.audience) : row.audience;
  const [updated] = await deps.db
    .update(posts)
    .set({
      body: input.text ?? row.body,
      media: input.photoKeys ? [] : row.media,
      audience,
      updatedAt: deps.clock.now(),
    })
    .where(eq(posts.id, postId))
    .returning();
  if (!updated) throw new AppError("internal", "Không sửa được bài đăng.");
  return toPost(deps, updated, actorId);
}

export async function deletePost(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  postId: string,
): Promise<void> {
  const row = await findPost(deps, actorId, postId);
  let allowed = row.authorId === actorId;
  if (!allowed && row.spaceId) {
    const role = await getRole(deps, row.spaceId, actorId);
    allowed = role === "owner" || role === "admin";
  }
  if (!allowed) throw forbidden("Bạn không có quyền xoá bài này.");
  const now = deps.clock.now();
  await deps.db.update(posts).set({ deletedAt: now, updatedAt: now }).where(eq(posts.id, postId));
}

export async function listFeed(
  deps: Pick<Deps, "db" | "config">,
  viewerId: string,
  query: PageQuery,
): Promise<PostPage> {
  const page = await feedPage(deps, viewerId, query);
  return { items: await toPosts(deps, page.posts, viewerId), nextCursor: page.nextCursor };
}

async function postList(
  deps: Pick<Deps, "db" | "config">,
  viewerId: string | null,
  kind: "userPosts" | "spacePosts",
  scope: SQL,
  query: PageQuery,
): Promise<PostPage> {
  const limit = Math.min(Math.max(query.limit ?? 20, 1), 50);
  const after = query.cursor ? await decodeCursor(deps.config.cursorSecret, kind, query.cursor) : null;
  const rows = await deps.db
    .select({ post: posts, createdAtRaw: sql<string>`${posts.createdAt}::text` })
    .from(posts)
    .where(
      and(
        scope,
        isNull(posts.deletedAt),
        visibleTo(viewerId),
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
    items: await toPosts(
      deps,
      page.map((row) => row.post),
      viewerId,
    ),
    nextCursor:
      rows.length > limit && last
        ? await encodeCursor(deps.config.cursorSecret, kind, {
            sortKey: last.createdAtRaw,
            id: last.post.id,
          })
        : null,
  };
}

export async function listUserPosts(
  deps: Pick<Deps, "db" | "config">,
  viewerId: string | null,
  userId: string,
  query: PageQuery,
): Promise<PostPage> {
  if (!(await getUserById(deps, userId))) throw notFound("Không tìm thấy người dùng.");
  return postList(deps, viewerId, "userPosts", eq(posts.authorId, userId), query);
}

export async function listSpacePosts(
  deps: Pick<Deps, "db" | "config">,
  viewerId: string | null,
  spaceId: string,
  query: PageQuery,
): Promise<PostPage> {
  const space = await findSpace(deps, spaceId);
  if (!space) throw notFound("Không tìm thấy xóm.");
  if (space.visibility === "private" && !(viewerId && (await getRole(deps, spaceId, viewerId)))) {
    throw notFound("Không tìm thấy xóm.");
  }
  return postList(deps, viewerId, "spacePosts", eq(posts.spaceId, spaceId), query);
}
