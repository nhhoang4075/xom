import { type DbOrTx, schema } from "@xom/db";
import type { ReportTargetPreview } from "@xom/protocol";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { deleteChatMessage, findVisibleChatMessage } from "#src/chat/chat-history.ts";
import { viewableFile } from "#src/files/file-read.ts";
import { deleteFile } from "#src/files/file-trash.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, notFound } from "#src/shared/errors.ts";
import { commentTargetId, deleteComment, getCommentTarget } from "#src/social/comments.ts";
import { deletePost } from "#src/social/posts.ts";
import { findSpace, getRole } from "#src/spaces/spaces.ts";
import { getUserById, toUserSummary } from "#src/users/profile.ts";

const { chatMessages, comments, files, posts, reports, users } = schema;

type ReportRow = typeof reports.$inferSelect;
export type ReportTargetRef = Pick<ReportRow, "targetKind" | "targetId">;

const PREVIEW_CHARS = 300;
const missing = () => notFound("Không tìm thấy nội dung này.");

export async function findReportTargetSpace(
  deps: Pick<Deps, "db">,
  viewerId: string,
  { targetKind, targetId }: ReportTargetRef,
): Promise<string | null> {
  switch (targetKind) {
    case "file":
      return (await viewableFile(deps, viewerId, targetId)).spaceId;
    case "post":
      return (await getCommentTarget(deps, viewerId, "post", targetId, "view")).spaceId;
    case "comment": {
      const [comment] = await deps.db
        .select()
        .from(comments)
        .where(and(eq(comments.id, targetId), isNull(comments.deletedAt)));
      if (!comment) throw missing();
      const parent = await getCommentTarget(
        deps,
        viewerId,
        comment.targetKind,
        commentTargetId(comment),
        "view",
      );
      return parent.spaceId;
    }
    case "chat_message":
      return (await findVisibleChatMessage(deps, viewerId, targetId)).spaceId;
    case "user":
      if (!(await getUserById(deps, targetId))) throw missing();
      return null;
    case "space": {
      const space = await findSpace(deps, targetId);
      if (!space || (space.visibility === "private" && !(await getRole(deps, targetId, viewerId))))
        throw missing();
      return null;
    }
    case "guestbook_entry":
      throw missing();
  }
}

export async function removeReportTarget(
  deps: { db: DbOrTx } & Pick<Deps, "clock" | "ids" | "eventBus" | "objectStore">,
  actorId: string,
  { targetKind, targetId }: ReportTargetRef,
): Promise<void> {
  const removers = {
    file: deleteFile,
    post: deletePost,
    comment: deleteComment,
    chat_message: deleteChatMessage,
    user: null,
    space: null,
    guestbook_entry: null,
  } as const;
  const remove = removers[targetKind];
  if (!remove) throw new AppError("validation_failed", "Không gỡ được loại nội dung này.");
  try {
    await remove(deps, actorId, targetId);
  } catch (err) {
    if (!(err instanceof AppError && err.code === "not_found")) throw err;
  }
}

export async function loadReportPreviews(
  deps: Pick<Deps, "db">,
  targets: readonly ReportTargetRef[],
): Promise<Map<string, ReportTargetPreview>> {
  const idsOf = (kind: ReportRow["targetKind"]) => [
    ...new Set(targets.filter((target) => target.targetKind === kind).map((target) => target.targetId)),
  ];
  const sources = [
    { ids: idsOf("file"), table: files, author: files.uploadedBy, text: files.name },
    { ids: idsOf("post"), table: posts, author: posts.authorId, text: posts.body },
    { ids: idsOf("comment"), table: comments, author: comments.authorId, text: comments.body },
    {
      ids: idsOf("chat_message"),
      table: chatMessages,
      author: chatMessages.authorId,
      text: chatMessages.body,
    },
  ];
  const found = await Promise.all(
    sources.map(({ ids, table, author, text }) =>
      ids.length
        ? deps.db
            .select({ id: table.id, text, author: users })
            .from(table)
            .innerJoin(users, eq(users.id, author))
            .where(and(inArray(table.id, ids), isNull(table.deletedAt)))
        : [],
    ),
  );
  return new Map(
    found
      .flat()
      .map((row) => [row.id, { author: toUserSummary(row.author), text: row.text.slice(0, PREVIEW_CHARS) }]),
  );
}
