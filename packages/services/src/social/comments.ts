import { can } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { Comment, CreateCommentRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import type { z } from "zod";
import { getVisibleMeetupRow } from "#src/calendar/meetups.ts";
import { fileWithRole } from "#src/files/file-access.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { readablePostCondition } from "#src/social/feed.ts";
import { findSpace, requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { comments, posts, reactions, users } = schema;
type CommentKind = CreateCommentRequest["targetKind"];

type CommentTarget = {
  spaceId: string | null;
  ownerId: string | null;
};

export function commentTargetId(row: typeof comments.$inferSelect): string {
  const targetId =
    row.targetKind === "post" ? row.postId : row.targetKind === "meetup" ? row.meetupId : row.fileId;
  if (!targetId) throw new AppError("internal", "Bình luận không có nội dung đích.");
  return targetId;
}

export async function getCommentTarget(
  deps: Pick<Deps, "db">,
  actorId: string | null,
  targetKind: CommentKind,
  targetId: string,
  intent: "view" | "comment",
): Promise<CommentTarget> {
  if (targetKind === "post") {
    const [post] = await deps.db.select().from(posts).where(eq(posts.id, targetId)).limit(1);
    if (!post || post.deletedAt) throw notFound("Không tìm thấy nội dung.");
    if (actorId) {
      const [visible] = await deps.db
        .select({ id: posts.id })
        .from(posts)
        .where(and(eq(posts.id, targetId), isNull(posts.deletedAt), readablePostCondition(actorId)))
        .limit(1);
      if (!visible) throw notFound("Không tìm thấy nội dung.");
    } else {
      if (post.audience !== "public") throw notFound("Không tìm thấy nội dung.");
      if (post.spaceId) {
        const space = await findSpace(deps, post.spaceId);
        if (!space || space.visibility === "private") throw notFound("Không tìm thấy nội dung.");
      }
    }
    return { spaceId: post.spaceId, ownerId: post.authorId };
  }

  if (!actorId) throw notFound("Không tìm thấy nội dung.");

  if (targetKind === "meetup") {
    const { row, role } = await getVisibleMeetupRow(deps, actorId, targetId);
    if (intent === "comment" && !can(role, "meetup.create")) {
      throw forbidden("Chỉ thành viên mới có thể bình luận.");
    }
    return { spaceId: row.spaceId, ownerId: row.hostId };
  }

  const { file, role } = await fileWithRole(deps, actorId, targetId);
  await requireMember(deps, file.spaceId, actorId);
  if (!file.completedAt || file.deletedAt || file.zoneId !== null || !file.uploadedBy) {
    throw notFound("Không tìm thấy nội dung.");
  }
  if (!can(role, "file.view")) throw forbidden("Bạn không xem được file này.");
  if (intent === "comment" && !can(role, "file.upload")) {
    throw forbidden("Chỉ thành viên mới có thể bình luận.");
  }
  return { spaceId: file.spaceId, ownerId: file.uploadedBy };
}

async function toComment(
  deps: Pick<Deps, "db">,
  row: typeof comments.$inferSelect,
  author: typeof users.$inferSelect,
  viewerId: string | null,
): Promise<Comment> {
  const reactionRows = await deps.db
    .select({ emoji: reactions.emoji, userId: reactions.userId })
    .from(reactions)
    .where(eq(reactions.commentId, row.id));
  const counts = new Map<string, { count: number; mine: boolean }>();
  for (const reaction of reactionRows) {
    const count = counts.get(reaction.emoji) ?? { count: 0, mine: false };
    count.count += 1;
    count.mine ||= reaction.userId === viewerId;
    counts.set(reaction.emoji, count);
  }
  return {
    commentId: row.id,
    targetKind: row.targetKind,
    targetId: commentTargetId(row),
    author: toUserSummary(author),
    text: row.body,
    reactions: [...counts].map(([emoji, count]) => ({ emoji, ...count })),
    createdAt: row.createdAt.toISOString(),
    editedAt: null,
  };
}

export async function listComments(
  deps: Pick<Deps, "db" | "config">,
  viewerId: string | null,
  query: { targetKind: CommentKind; targetId: string; cursor?: string; limit?: number },
): Promise<{ items: Comment[]; nextCursor: string | null }> {
  await getCommentTarget(deps, viewerId, query.targetKind, query.targetId, "view");
  const limit = Math.min(Math.max(query.limit ?? 20, 1), 100);
  const after = query.cursor ? await decodeCursor(deps.config.cursorSecret, "comments", query.cursor) : null;
  const targetColumn =
    query.targetKind === "post"
      ? comments.postId
      : query.targetKind === "meetup"
        ? comments.meetupId
        : comments.fileId;
  const rows = await deps.db
    .select({ comment: comments, author: users, createdAtRaw: sql<string>`${comments.createdAt}::text` })
    .from(comments)
    .innerJoin(users, eq(users.id, comments.authorId))
    .where(
      and(
        eq(comments.targetKind, query.targetKind),
        eq(targetColumn, query.targetId),
        isNull(comments.deletedAt),
        after
          ? sql`(${comments.createdAt}, ${comments.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(comments.createdAt), desc(comments.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  return {
    items: await Promise.all(page.map((row) => toComment(deps, row.comment, row.author, viewerId))),
    nextCursor:
      rows.length > limit && last
        ? await encodeCursor(deps.config.cursorSecret, "comments", {
            sortKey: last.createdAtRaw,
            id: last.comment.id,
          })
        : null,
  };
}

export async function createComment(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  authorId: string,
  input: z.output<typeof CreateCommentRequest>,
): Promise<Comment> {
  const target = await getCommentTarget(deps, authorId, input.targetKind, input.targetId, "comment");
  const now = deps.clock.now();
  const [row] = await deps.db
    .insert(comments)
    .values({
      authorId,
      targetKind: input.targetKind,
      postId: input.targetKind === "post" ? input.targetId : null,
      meetupId: input.targetKind === "meetup" ? input.targetId : null,
      fileId: input.targetKind === "file" ? input.targetId : null,
      body: input.text,
      createdAt: now,
      updatedAt: now,
    })
    .returning();
  if (!row) throw new AppError("internal", "Không thể tạo bình luận.");
  const [author] = await deps.db.select().from(users).where(eq(users.id, authorId)).limit(1);
  if (!author) throw notFound("Không tìm thấy người dùng.");
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "comment.created",
    v: BUS_EVENT_VERSION,
    t: now.getTime(),
    spaceId: target.spaceId,
    data: { commentId: row.id, authorId, targetKind: input.targetKind, targetId: input.targetId },
  });
  return toComment(deps, row, author, authorId);
}

export async function deleteComment(
  deps: Pick<Deps, "db" | "clock">,
  actorId: string,
  commentId: string,
): Promise<void> {
  const [row] = await deps.db
    .select()
    .from(comments)
    .where(and(eq(comments.id, commentId), isNull(comments.deletedAt)))
    .limit(1);
  if (!row) throw notFound("Không tìm thấy bình luận.");
  const targetId = commentTargetId(row);
  const target = await getCommentTarget(deps, actorId, row.targetKind, targetId, "view");
  let canDelete = row.authorId === actorId || target.ownerId === actorId;
  if (target.spaceId) {
    const { role } = await requireMember(deps, target.spaceId, actorId);
    canDelete ||= role === "owner" || role === "admin";
  }
  if (!canDelete) throw forbidden("Bạn không có quyền xoá bình luận này.");
  const now = deps.clock.now();
  await deps.db.update(comments).set({ deletedAt: now, updatedAt: now }).where(eq(comments.id, commentId));
}
