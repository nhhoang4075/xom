import type { UserSummary } from "@xom/protocol";

type Page<T> = { items: T[]; nextCursor: string | null };
type FollowTarget = { targetKind: "user" | "space"; targetId: string };
export type MutualFriend = { id: string; name: string; handle: string | null; photoKey: string | null };

function pager<T>(load: (cursor?: string) => Promise<Page<T>>, keep: (item: T) => void) {
  const seen = new Set<string>();
  let cursor: string | undefined;
  let done = false;
  return {
    get done() {
      return done;
    },
    async next() {
      if (done) return;
      const page = await load(cursor);
      page.items.forEach(keep);
      cursor = page.nextCursor ?? undefined;
      done = !cursor;
      if (!cursor) return;
      if (seen.has(cursor)) throw new Error("Repeated pagination cursor");
      seen.add(cursor);
    },
  };
}

export async function mutualFriends(
  loadFollowers: (cursor?: string) => Promise<Page<UserSummary>>,
  loadFollowing: (cursor?: string) => Promise<Page<FollowTarget>>,
  onProgress: (found: MutualFriend[]) => boolean = () => true,
): Promise<MutualFriend[]> {
  const followers = new Map<string, MutualFriend>();
  const following = new Set<string>();
  const found = () => [...followers.values()].filter((user) => following.has(user.id));
  const pagers = [
    pager(loadFollowers, (user) => {
      followers.set(user.userId, {
        id: user.userId,
        name: user.displayName,
        handle: user.handle,
        photoKey: user.photoKey,
      });
    }),
    pager(loadFollowing, (target) => {
      if (target.targetKind === "user") following.add(target.targetId);
    }),
  ];
  while (pagers.some((pages) => !pages.done)) {
    const results = await Promise.allSettled(pagers.map((pages) => pages.next()));
    const wanted = onProgress(found());
    const failed = results.find((result) => result.status === "rejected");
    if (failed) throw failed.reason;
    if (!wanted) break;
  }
  return found();
}
