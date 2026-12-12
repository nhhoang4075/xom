import { and, asc, desc, eq, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "#src/client.ts";
import { spaceBans, spaceMembers, spaces } from "#src/schema/index.ts";

const viewerMembership = alias(spaceMembers, "viewer_membership");
const profileMembership = alias(spaceMembers, "profile_membership");
const viewerBan = alias(spaceBans, "viewer_ban");
const profileBan = alias(spaceBans, "profile_ban");

export async function listSharedSpacesForProfile(db: Db, viewerUserId: string, profileUserId: string) {
  return db
    .select({ spaceId: spaces.id, name: spaces.name })
    .from(viewerMembership)
    .innerJoin(
      profileMembership,
      and(
        eq(profileMembership.spaceId, viewerMembership.spaceId),
        eq(profileMembership.userId, profileUserId),
      ),
    )
    .innerJoin(spaces, and(eq(spaces.id, viewerMembership.spaceId), isNull(spaces.deletedAt)))
    .leftJoin(
      viewerBan,
      and(eq(viewerBan.spaceId, viewerMembership.spaceId), eq(viewerBan.userId, viewerUserId)),
    )
    .leftJoin(
      profileBan,
      and(eq(profileBan.spaceId, viewerMembership.spaceId), eq(profileBan.userId, profileUserId)),
    )
    .where(
      and(eq(viewerMembership.userId, viewerUserId), isNull(viewerBan.userId), isNull(profileBan.userId)),
    )
    .orderBy(desc(viewerMembership.createdAt), asc(spaces.id));
}
