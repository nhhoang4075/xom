import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "#src/client.ts";
import { follows, spaceBans, spaceMembers, spaces, userSettings, users } from "#src/schema/index.ts";

const followsBack = alias(follows, "follows_back");
const viewerMembership = alias(spaceMembers, "viewer_membership");
const viewerBan = alias(spaceBans, "viewer_ban");
const viewer = alias(users, "viewer");

export function listFriendMemberships(db: Db, viewerId: string) {
  return db
    .select({
      user: { id: users.id, handle: users.handle, displayName: users.displayName, photoKey: users.photoKey },
      audience: sql<string | null>`${userSettings.settings} #>> '{privacy,presenceVisibleTo}'`,
      spaceId: spaces.id,
      name: spaces.name,
      visibility: spaces.visibility,
      viewerIsMember: sql<boolean>`${viewerMembership.userId} is not null and ${viewerBan.userId} is null`,
    })
    .from(follows)
    .innerJoin(viewer, eq(viewer.id, follows.followerId))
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
    .innerJoin(spaceMembers, eq(spaceMembers.userId, users.id))
    .innerJoin(spaces, and(eq(spaces.id, spaceMembers.spaceId), isNull(spaces.deletedAt)))
    .leftJoin(spaceBans, and(eq(spaceBans.spaceId, spaces.id), eq(spaceBans.userId, users.id)))
    .leftJoin(
      viewerMembership,
      and(eq(viewerMembership.spaceId, spaces.id), eq(viewerMembership.userId, viewer.id)),
    )
    .leftJoin(viewerBan, and(eq(viewerBan.spaceId, spaces.id), eq(viewerBan.userId, viewer.id)))
    .where(
      and(
        eq(follows.followerId, viewerId),
        eq(follows.targetKind, "user"),
        isNull(viewer.deletedAt),
        isNull(viewer.deletionRequestedAt),
        isNull(users.deletedAt),
        isNull(users.deletionRequestedAt),
        isNull(spaceBans.userId),
      ),
    );
}
