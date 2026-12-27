import type { Post } from "@xom/protocol";

export const REACTION_CHOICES = [
  { emoji: "👋", key: "wave" },
  { emoji: "❤️", key: "heart" },
  { emoji: "😂", key: "laugh" },
  { emoji: "👍", key: "thumbs_up" },
  { emoji: "👎", key: "thumbs_down" },
  { emoji: "🎉", key: "party" },
] as const;

export type FeedPage = { items: Post[]; nextCursor: string | null };
export type FeedData = { pages: FeedPage[]; pageParams: unknown[] };

export function withReaction(reactions: Post["reactions"], emoji: string, mine: boolean): Post["reactions"] {
  const found = reactions.find((entry) => entry.emoji === emoji);
  if (!found) return mine ? [...reactions, { emoji, count: 1, mine: true }] : reactions;
  if (found.mine === mine) return reactions;
  const count = found.count + (mine ? 1 : -1);
  return count === 0
    ? reactions.filter((entry) => entry !== found)
    : reactions.map((entry) => (entry === found ? { emoji, count, mine } : entry));
}

export function mapPost(data: FeedData, postId: string, change: (post: Post) => Post): FeedData {
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.map((post) => (post.postId === postId ? change(post) : post)),
    })),
  };
}

export function removePost(data: FeedData, postId: string): FeedData {
  return {
    ...data,
    pages: data.pages.map((page) => ({
      ...page,
      items: page.items.filter((post) => post.postId !== postId),
    })),
  };
}

export function prependPost(data: FeedData, post: Post): FeedData {
  const [first, ...rest] = data.pages;
  if (!first) return data;
  return { ...data, pages: [{ ...first, items: [post, ...first.items] }, ...rest] };
}

export function countNewPosts(shown: readonly Post[], latest: readonly Post[]): number {
  const known = new Set(shown.map((post) => post.postId));
  const newestShown = shown.reduce((max, post) => (post.createdAt > max ? post.createdAt : max), "");
  return latest.filter((post) => !known.has(post.postId) && post.createdAt > newestShown).length;
}

export function reactionSummaryLabel({ displayNames, total }: Post["reactionSummary"]): string | null {
  if (total === 0) return null;
  if (displayNames.length === 0) return `${total} người`;
  const others = total - displayNames.length;
  if (others > 0) return `${displayNames.join(", ")} và ${others} người khác`;
  return displayNames.join(" và ");
}
