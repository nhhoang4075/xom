import type { schema } from "@xom/db";
import type { Post } from "@xom/protocol";

type ReactionRow = Pick<typeof schema.reactions.$inferSelect, "emoji" | "userId"> &
  Pick<typeof schema.users.$inferSelect, "displayName">;

export function summarizeReactions(
  rows: ReactionRow[],
  viewerId: string | null,
): Pick<Post, "reactions" | "reactionSummary"> {
  const counts = new Map<string, { count: number; mine: boolean }>();
  const names = new Map<string, string>();
  // TODO(spec/01 F-SOC-10): leave out users blocked in either direction
  for (const { emoji, userId, displayName } of rows) {
    const entry = counts.get(emoji) ?? { count: 0, mine: false };
    entry.count += 1;
    entry.mine ||= userId === viewerId;
    counts.set(emoji, entry);
    names.set(userId, displayName);
  }
  return {
    reactions: [...counts].map(([emoji, entry]) => ({ emoji, ...entry })),
    reactionSummary: { displayNames: [...names.values()].slice(0, 2), total: names.size },
  };
}
