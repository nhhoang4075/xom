import type { UserSummary } from "@xom/protocol";

type Page<T> = { items: T[]; nextCursor: string | null };
type FollowTarget = { targetKind: "user" | "space"; targetId: string };

async function allPages<T>(load: (cursor?: string) => Promise<Page<T>>): Promise<T[]> {
  const items: T[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  do {
    const page = await load(cursor);
    items.push(...page.items);
    cursor = page.nextCursor ?? undefined;
    if (cursor) {
      if (seen.has(cursor)) throw new Error("Repeated pagination cursor");
      seen.add(cursor);
    }
  } while (cursor);
  return items;
}

export async function mutualFriends(
  loadFollowers: (cursor?: string) => Promise<Page<UserSummary>>,
  loadFollowing: (cursor?: string) => Promise<Page<FollowTarget>>,
) {
  const [followers, following] = await Promise.all([allPages(loadFollowers), allPages(loadFollowing)]);
  const ids = new Set(following.filter((item) => item.targetKind === "user").map((item) => item.targetId));
  return [
    ...new Map(
      followers
        .filter((user) => ids.has(user.userId))
        .map((user) => [
          user.userId,
          { id: user.userId, name: user.displayName, handle: user.handle, photoKey: user.photoKey },
        ]),
    ).values(),
  ];
}
