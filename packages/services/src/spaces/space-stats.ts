import { canSeePresence, DEFAULT_PRESENCE_AUDIENCE, type PlacedItem, spaceStars } from "@xom/core/rules";
import { listFriendMemberships, schema } from "@xom/db";
import type { Space } from "@xom/protocol";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { readSpaceLevels } from "#src/economy/space-level.ts";
import type { Deps } from "#src/shared/deps.ts";

const { spaceItems, spaceMembers, userSettings, spaces, users } = schema;
const peer = alias(spaceMembers, "peer");
const viewer = alias(spaceMembers, "viewer");

type StatsDeps = Pick<Deps, "db"> & Partial<Pick<Deps, "presenceStore">>;
export type SpaceStats = Pick<Space, "stars" | "memberCount" | "onlineCount" | "spaceLevel">;

export async function readSpaceStats(
  { db, presenceStore }: StatsDeps,
  ids: string[],
  viewerId: string | null,
) {
  const stats = new Map<string, SpaceStats>();
  if (!ids.length) return stats;
  const shared = viewerId
    ? db
        .select({ userId: peer.userId })
        .from(peer)
        .innerJoin(viewer, and(eq(viewer.spaceId, peer.spaceId), eq(viewer.userId, viewerId)))
        .innerJoin(spaces, and(eq(spaces.id, peer.spaceId), isNull(spaces.deletedAt)))
    : null;
  const [members, items, levels, friendships] = await Promise.all([
    db
      .select({
        spaceId: spaceMembers.spaceId,
        userId: spaceMembers.userId,
        audience: sql<string | null>`${userSettings.settings} #>> '{privacy,presenceVisibleTo}'`,
        sharesSpace: shared ? sql<boolean>`${inArray(spaceMembers.userId, shared)}` : sql<boolean>`false`,
        deleted: sql<boolean>`${users.deletedAt} is not null or ${users.deletionRequestedAt} is not null`,
      })
      .from(spaceMembers)
      .innerJoin(users, eq(users.id, spaceMembers.userId))
      .leftJoin(userSettings, eq(userSettings.userId, spaceMembers.userId))
      .where(inArray(spaceMembers.spaceId, ids)),
    db
      .select({ spaceId: spaceItems.spaceId, itemKey: spaceItems.itemKey, level: spaceItems.level })
      .from(spaceItems)
      .where(and(inArray(spaceItems.spaceId, ids), isNull(spaceItems.storedAt))),
    readSpaceLevels({ db }, ids),
    viewerId && presenceStore ? listFriendMemberships(db, viewerId) : [],
  ]);
  const friends = new Set(friendships.map(({ user }) => user.id));
  const placed = new Map<string, PlacedItem[]>();
  for (const item of items) {
    const group = placed.get(item.spaceId) ?? [];
    group.push(item);
    placed.set(item.spaceId, group);
  }
  for (const id of ids) {
    const { stars, utility, scenery } = spaceStars(placed.get(id) ?? []);
    stats.set(id, {
      stars: { total: stars, utility, scenery },
      spaceLevel: levels.get(id) ?? 1,
      memberCount: 0,
      onlineCount: 0,
    });
  }
  const visible = new Map<string, string[]>();
  for (const { spaceId, userId, audience, sharesSpace, deleted } of members) {
    const entry = stats.get(spaceId);
    if (!entry) continue;
    entry.memberCount++;
    if (!presenceStore || deleted) continue;
    if (
      userId !== viewerId &&
      !canSeePresence({
        visibleTo: audience ?? DEFAULT_PRESENCE_AUDIENCE,
        isFriend: friends.has(userId),
        sharesSpace,
      })
    )
      continue;
    const group = visible.get(spaceId) ?? [];
    group.push(userId);
    visible.set(spaceId, group);
  }
  if (presenceStore)
    await Promise.all(
      [...visible].map(async ([id, userIds]) => {
        const records = await presenceStore.getMany(id, userIds);
        const entry = stats.get(id);
        if (entry)
          entry.onlineCount = [...records.values()].filter((record) => record.state !== "offline").length;
      }),
    );
  return stats;
}
