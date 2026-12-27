import { canSeePresence, canSeePresenceSpaceName, DEFAULT_PRESENCE_AUDIENCE } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { ListOnlineFriendsResponse } from "@xom/protocol";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Deps } from "#src/shared/deps.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { follows, spaceBans, spaceMembers, spaces, userSettings, users } = schema;

type SeenSpace = { space: { id: string; name: string } | null; connectedAt: number };

async function listFriends(deps: Pick<Deps, "db">, userId: string) {
  const followsBack = alias(follows, "follows_back");
  return deps.db
    .select({ user: users, settings: userSettings.settings })
    .from(follows)
    .innerJoin(
      followsBack,
      and(
        eq(followsBack.followerId, follows.targetUserId),
        eq(followsBack.targetKind, "user"),
        eq(followsBack.targetUserId, follows.followerId),
      ),
    )
    .innerJoin(users, eq(users.id, follows.targetUserId))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(eq(follows.followerId, userId), eq(follows.targetKind, "user"), isNull(users.deletedAt)));
}

async function listMemberships(deps: Pick<Deps, "db">, userIds: string[]) {
  return deps.db
    .select({
      userId: spaceMembers.userId,
      spaceId: spaces.id,
      name: spaces.name,
      visibility: spaces.visibility,
    })
    .from(spaceMembers)
    .innerJoin(spaces, and(eq(spaces.id, spaceMembers.spaceId), isNull(spaces.deletedAt)))
    .leftJoin(
      spaceBans,
      and(eq(spaceBans.spaceId, spaceMembers.spaceId), eq(spaceBans.userId, spaceMembers.userId)),
    )
    .where(and(inArray(spaceMembers.userId, userIds), isNull(spaceBans.userId)));
}

export async function listOnlineFriends(
  deps: Pick<Deps, "db" | "presenceStore">,
  userId: string,
): Promise<ListOnlineFriendsResponse> {
  const friends = await listFriends(deps, userId);
  if (friends.length === 0) return { items: [] };

  const memberships = await listMemberships(deps, [userId, ...friends.map(({ user }) => user.id)]);
  const viewerSpaces = new Set(memberships.filter((m) => m.userId === userId).map((m) => m.spaceId));
  const sharing = new Set(memberships.filter((m) => viewerSpaces.has(m.spaceId)).map((m) => m.userId));

  const visible = friends.filter(({ user, settings }) => {
    const privacy = (settings as { privacy?: { presenceVisibleTo?: string } } | null)?.privacy;
    return canSeePresence({
      visibleTo: privacy?.presenceVisibleTo ?? DEFAULT_PRESENCE_AUDIENCE,
      isFriend: true,
      sharesSpace: sharing.has(user.id),
    });
  });
  const visibleIds = new Set(visible.map(({ user }) => user.id));

  const membersBySpace = new Map<string, typeof memberships>();
  for (const member of memberships) {
    if (!visibleIds.has(member.userId)) continue;
    const members = membersBySpace.get(member.spaceId);
    if (members) members.push(member);
    else membersBySpace.set(member.spaceId, [member]);
  }
  const latest = new Map<string, SeenSpace>();
  await Promise.all(
    [...membersBySpace].map(async ([spaceId, members]) => {
      const records = await deps.presenceStore.getMany(
        spaceId,
        members.map((m) => m.userId),
      );
      for (const member of members) {
        const record = records.get(member.userId);
        if (!record || record.state === "offline") continue;
        const seen = latest.get(member.userId);
        if (seen && seen.connectedAt >= record.connectedAt) continue;
        const named = canSeePresenceSpaceName({
          visibility: member.visibility,
          viewerIsMember: viewerSpaces.has(spaceId),
        });
        const space = named ? { id: spaceId, name: member.name } : null;
        latest.set(member.userId, { space, connectedAt: record.connectedAt });
      }
    }),
  );

  return {
    items: visible
      .flatMap(({ user }) => {
        const seen = latest.get(user.id);
        return seen ? [{ user: toUserSummary(user), seen }] : [];
      })
      .sort((a, b) => b.seen.connectedAt - a.seen.connectedAt || a.user.userId.localeCompare(b.user.userId))
      .map(({ user, seen }) => ({
        user,
        spaceId: seen.space?.id ?? null,
        spaceName: seen.space?.name ?? null,
      })),
  };
}
