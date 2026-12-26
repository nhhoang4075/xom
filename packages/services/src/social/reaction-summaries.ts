import { schema } from "@xom/db";
import { type Post, REACTION_DISPLAY_NAME_LIMIT, type ReactionRequest } from "@xom/protocol";
import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";

const { reactions, users } = schema;

type ReactionCount = Post["reactions"][number];
export type ReactionData = Pick<Post, "reactions" | "reactionSummary">;

export function emptyReactions(): ReactionData {
  return { reactions: [], reactionSummary: { displayNames: [], total: 0 } };
}

export async function reactionsByTarget(
  deps: Pick<Deps, "db">,
  kind: ReactionRequest["targetKind"],
  readableIds: string[],
  viewerId: string | null,
): Promise<Map<string, ReactionData>> {
  const result = new Map<string, ReactionData>();
  if (!readableIds.length) return result;
  const target = kind === "post" ? reactions.postId : reactions.commentId;
  const rows = await deps.db
    .select({
      targetId: target,
      userId: users.id,
      displayName: users.displayName,
      emojis: sql<string[]>`json_agg(${reactions.emoji} order by ${reactions.emoji})`,
    })
    .from(reactions)
    .innerJoin(users, eq(users.id, reactions.userId))
    // TODO(spec/01 F-SOC-10): Exclude users blocked in either direction when user_blocks exists (#515).
    .where(and(inArray(target, readableIds), isNull(users.deletedAt)))
    .groupBy(target, users.id)
    .orderBy(target, desc(sql`max(${reactions.createdAt})`), users.id);

  const counts = new Map<string, ReactionCount>();
  for (const row of rows) {
    if (!row.targetId) continue;
    let data = result.get(row.targetId);
    if (!data) {
      data = emptyReactions();
      result.set(row.targetId, data);
      counts.clear();
    }
    const { reactionSummary } = data;
    reactionSummary.total++;
    if (reactionSummary.displayNames.length < REACTION_DISPLAY_NAME_LIMIT) {
      reactionSummary.displayNames.push(row.displayName);
    }
    for (const emoji of row.emojis) {
      let count = counts.get(emoji);
      if (!count) {
        count = { emoji, count: 0, mine: false };
        counts.set(emoji, count);
        data.reactions.push(count);
      }
      count.count++;
      count.mine ||= row.userId === viewerId;
    }
  }
  return result;
}
