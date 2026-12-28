import { schema } from "@xom/db";
import type { CreatePostRequest, Post, RecapSource, UpdatePostRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, count, desc, eq, inArray, isNull, or, type SQL, sql } from "drizzle-orm";
import type { z } from "zod";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, forbidden, isUniqueViolation, notFound } from "#src/shared/errors.ts";
import { feedPage, visiblePostCondition } from "#src/social/feed.ts";
import { requireUploadedPostPhotos } from "#src/social/post-photos.ts";
import { emptyReactions, reactionsByTarget } from "#src/social/reaction-summaries.ts";
import { findRecapPost } from "#src/social/recap-drafts.ts";
import { namedInPostCondition, participantsByPost, recapPeople } from "#src/social/recap-people.ts";
import { type RecapSession, requireRecapSession } from "#src/social/recap-sessions.ts";
import { findSpace, getRole, requireMember } from "#src/spaces/spaces.ts";
import { getUserById, toUserSummary } from "#src/users/profile.ts";

const { comments, postParticipants, posts, users } = schema;

type PostRow = typeof posts.$inferSelect;
type PageQuery = { cursor?: string; limit?: number };
type PostPage = { items: Post[]; nextCursor: string | null };

const invalid = (message: string) => new AppError("validation_failed", message);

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
  const reactions = await reactionsByTarget(deps, "post", postIds, viewerId);
  const participants = await participantsByPost(
    deps,
    rows.filter((row) => row.kind === "recap").map((row) => row.id),
  );

  const authorById = new Map(authors.map((author) => [author.id, author]));
  const commentsByPost = new Map(commentCounts.map((row) => [row.postId, row.total]));
  return rows.map((row) => {
    const author = authorById.get(row.authorId);
    if (!author) throw new AppError("internal", "Bài đăng không có tác giả.");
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
          ? { kind: row.recapRefKind as RecapSource["kind"], id: row.recapRefId }
          : null,
      participants: participants.get(row.id) ?? [],
      commentCount: commentsByPost.get(row.id) ?? 0,
      ...(reactions.get(row.id) ?? emptyReactions()),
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

async function recapTaken(deps: Pick<Deps, "db">, source: RecapSource) {
  return conflict("Buổi này đã có bài tóm tắt.", { postId: await findRecapPost(deps, source) });
}

async function insertPost(
  deps: Pick<Deps, "db">,
  values: typeof posts.$inferInsert,
  session: RecapSession | null,
): Promise<PostRow> {
  const people = session ? await recapPeople(deps, session.attendeeIds, null) : [];
  const others = people.filter(({ userId }) => userId !== values.authorId);
  try {
    return await deps.db.transaction(async (tx) => {
      const [row] = await tx.insert(posts).values(values).returning();
      if (!row) throw new AppError("internal", "Không thể đăng bài.");
      if (others.length > 0) {
        await tx.insert(postParticipants).values(others.map(({ userId }) => ({ postId: row.id, userId })));
      }
      return row;
    });
  } catch (error) {
    if (session && isUniqueViolation(error)) throw await recapTaken(deps, session.source);
    throw error;
  }
}

export async function createPost(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus" | "objectStore">,
  authorId: string,
  input: z.output<typeof CreatePostRequest>,
): Promise<Post> {
  const session = input.recapSource ? await requireRecapSession(deps, authorId, input.recapSource) : null;
  if (session && input.spaceId !== undefined && input.spaceId !== session.spaceId) {
    throw invalid("Bài tóm tắt chỉ đăng được trong xóm của buổi đó.");
  }
  if (session && (await findRecapPost(deps, session.source))) throw await recapTaken(deps, session.source);

  const spaceId = session?.spaceId ?? input.spaceId ?? null;
  if (spaceId !== null) await requireWriter(deps, spaceId, authorId);
  const audience = await audienceFor(deps, spaceId, input.audience);
  await requireUploadedPostPhotos(deps, authorId, input.photoKeys);
  const now = deps.clock.now();
  const row = await insertPost(
    deps,
    {
      authorId,
      spaceId,
      audience,
      body: input.text,
      media: input.photoKeys.map((photoKey) => ({ photoKey })),
      ...(session ? { kind: "recap", recapRefKind: session.source.kind, recapRefId: session.source.id } : {}),
      createdAt: now,
      updatedAt: now,
    },
    session,
  );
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
    .where(and(eq(posts.id, postId), isNull(posts.deletedAt), visiblePostCondition(viewerId)))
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
  deps: Pick<Deps, "db" | "clock" | "objectStore">,
  actorId: string,
  postId: string,
  input: z.output<typeof UpdatePostRequest>,
): Promise<Post> {
  const row = await findPost(deps, actorId, postId);
  if (row.authorId !== actorId) throw forbidden("Chỉ người đăng mới sửa được bài.");
  if (row.spaceId !== null) await requireWriter(deps, row.spaceId, actorId);
  if (input.photoKeys) await requireUploadedPostPhotos(deps, actorId, input.photoKeys);
  const audience = input.audience ? await audienceFor(deps, row.spaceId, input.audience) : row.audience;
  const [updated] = await deps.db
    .update(posts)
    .set({
      body: input.text ?? row.body,
      media: input.photoKeys?.map((photoKey) => ({ photoKey })) ?? row.media,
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
  scope: SQL | undefined,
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
        visiblePostCondition(viewerId),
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
  const named = await namedInPostCondition(deps, userId);
  return postList(deps, viewerId, "userPosts", or(eq(posts.authorId, userId), named), query);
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
