import { canSeePresence, canSeePresenceSpaceName, DEFAULT_PRESENCE_AUDIENCE } from "@xom/core/rules";
import { listFriendMemberships } from "@xom/db";
import type { ListOnlineFriendsResponse } from "@xom/protocol";
import type { Deps } from "#src/shared/deps.ts";
import { toUserSummary } from "#src/users/profile.ts";

async function visibleMemberships(db: Deps["db"], viewerId: string) {
  const memberships = await listFriendMemberships(db, viewerId);
  const sharing = new Set(memberships.filter((m) => m.viewerIsMember).map((m) => m.user.id));
  return memberships.filter(({ user, audience }) =>
    canSeePresence({
      visibleTo: audience ?? DEFAULT_PRESENCE_AUDIENCE,
      isFriend: true,
      sharesSpace: sharing.has(user.id),
    }),
  );
}

export async function listOnlineFriends(
  deps: Pick<Deps, "db" | "presenceStore">,
  userId: string,
): Promise<ListOnlineFriendsResponse> {
  const memberships = await visibleMemberships(deps.db, userId);
  const membersBySpace = new Map<string, string[]>();
  for (const { spaceId, user } of memberships) {
    const members = membersBySpace.get(spaceId);
    if (members) members.push(user.id);
    else membersBySpace.set(spaceId, [user.id]);
  }

  const connections = new Map<string, Map<string, number>>();
  await Promise.all(
    [...membersBySpace].map(async ([spaceId, members]) => {
      const records = await deps.presenceStore.getMany(spaceId, members);
      const online = new Map<string, number>();
      for (const id of members) {
        const record = records.get(id);
        if (record && record.state !== "offline") online.set(id, record.connectedAt);
      }
      if (online.size) connections.set(spaceId, online);
    }),
  );
  if (!connections.size) return { items: [] };

  const current = await visibleMemberships(deps.db, userId);
  type Item = ListOnlineFriendsResponse["items"][number];
  const latest = new Map<string, { connectedAt: number; item: Item }>();
  for (const member of current) {
    const { user, spaceId, name } = member;
    const connectedAt = connections.get(spaceId)?.get(user.id);
    if (connectedAt === undefined) continue;
    const seen = latest.get(user.id);
    if (seen && seen.connectedAt >= connectedAt) continue;
    const named = canSeePresenceSpaceName(member);
    latest.set(user.id, {
      connectedAt,
      item: {
        user: toUserSummary(user),
        spaceId: named ? spaceId : null,
        spaceName: named ? name : null,
      },
    });
  }

  return {
    items: [...latest.values()]
      .sort((a, b) => b.connectedAt - a.connectedAt || a.item.user.userId.localeCompare(b.item.user.userId))
      .map(({ item }) => item),
  };
}
