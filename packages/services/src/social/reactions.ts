import { schema } from "@xom/db";
import type { ReactionRequest } from "@xom/protocol";
import { BUS_EVENT_VERSION } from "@xom/protocol/bus";
import { and, eq, isNull } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { notFound } from "#src/shared/errors.ts";
import { commentTargetId, getCommentTarget } from "#src/social/comments.ts";

const { comments, reactions } = schema;

async function visibleSpaceId(
  deps: Pick<Deps, "db">,
  userId: string,
  input: ReactionRequest,
): Promise<string | null> {
  if (input.targetKind === "post") {
    return (await getCommentTarget(deps, userId, "post", input.targetId, "view")).spaceId;
  }
  const [comment] = await deps.db
    .select()
    .from(comments)
    .where(and(eq(comments.id, input.targetId), isNull(comments.deletedAt)))
    .limit(1);
  if (!comment) throw notFound("Không tìm thấy nội dung.");
  const target = await getCommentTarget(deps, userId, comment.targetKind, commentTargetId(comment), "view");
  return target.spaceId;
}

export async function addReaction(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  userId: string,
  input: ReactionRequest,
): Promise<void> {
  const spaceId = await visibleSpaceId(deps, userId, input);
  const inserted = await deps.db
    .insert(reactions)
    .values({
      userId,
      postId: input.targetKind === "post" ? input.targetId : null,
      commentId: input.targetKind === "comment" ? input.targetId : null,
      emoji: input.emoji,
    })
    .onConflictDoNothing()
    .returning({ id: reactions.id });
  if (inserted.length === 0) return;
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    type: "reaction.added",
    v: BUS_EVENT_VERSION,
    t: deps.clock.now().getTime(),
    spaceId,
    data: { userId, targetKind: input.targetKind, targetId: input.targetId, emoji: input.emoji },
  });
}

export async function removeReaction(
  deps: Pick<Deps, "db">,
  userId: string,
  input: ReactionRequest,
): Promise<void> {
  const column = input.targetKind === "post" ? reactions.postId : reactions.commentId;
  await deps.db
    .delete(reactions)
    .where(and(eq(reactions.userId, userId), eq(column, input.targetId), eq(reactions.emoji, input.emoji)));
}
