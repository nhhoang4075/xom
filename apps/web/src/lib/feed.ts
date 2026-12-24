import type { Post } from "@xom/protocol";

export const REACTION_CHOICES = ["❤️", "👍", "😂", "😮", "😢", "🎉"] as const;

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

export function reactionSummaryLabel(summary: Post["reactionSummary"] | null | undefined): string | null {
  if (!summary || summary.total === 0) return null;
  const { displayNames, total } = summary;
  const others = Math.max(0, total - displayNames.length);
  if (!displayNames.length) return `${total} người`;
  if (!others) return displayNames.join(", ");
  return `${displayNames.join(", ")} và ${others} người khác`;
}
