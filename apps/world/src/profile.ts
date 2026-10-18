/** Read-side queries world needs to build a SpaceSim and join members (world never writes these tables). */
import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import type { Role } from "@xom/core/rules";
import { type JoinParams, type MapData, TEST_MAP_DATA } from "@xom/core/sim";
import { type Db, schema } from "@xom/db";
import { Look } from "@xom/protocol";
import { and, eq, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

const { users, zones, zoneAccess, spaceMembers, spaceBans, userSettings, follows } = schema;

const defaultLook: Look = {
  body: DEFAULT_LOOK.body.itemKey,
  skin: DEFAULT_LOOK.skin.itemKey,
  eyes: DEFAULT_LOOK.eyes.itemKey,
  hair: DEFAULT_LOOK.hair.itemKey,
  top: DEFAULT_LOOK.top.itemKey,
  bottom: DEFAULT_LOOK.bottom.itemKey,
  shoes: DEFAULT_LOOK.shoes.itemKey,
  accessory: null,
};

export interface SpaceMap {
  data: MapData;
  /** Zone ids that exist in the `zones` table for this space: only these can be written to zone_visits/chat. */
  persistedZoneIds: Set<string>;
}

/**
 * TODO(spec/12): there is no per-space map data yet (templates, `maps:build`, `grid.json`), so every space uses
 * TEST_MAP_DATA. Zones are matched to the space's `zones` rows by `zone_key = mapKey`; a matching row supplies the
 * real zone id, name, privacy and mode. Map zones without a row keep their fixture id and are not persisted.
 */
export async function loadSpaceMap(db: Db, spaceId: string): Promise<SpaceMap> {
  const rows = await db.select().from(zones).where(eq(zones.spaceId, spaceId));
  const byKey = new Map(rows.map((r) => [r.zoneKey, r]));
  const persistedZoneIds = new Set<string>();
  const data: MapData = {
    ...TEST_MAP_DATA,
    zones: TEST_MAP_DATA.zones.map((z) => {
      const row = byKey.get(z.mapKey);
      if (!row) return z;
      persistedZoneIds.add(row.id);
      return { ...z, zoneId: row.id, name: row.name, privacy: row.privacy, mode: row.mode };
    }),
  };
  return { data, persistedZoneIds };
}

export type MemberProfile = Omit<JoinParams, "savedPosition" | "focusSession">;

/** Profile for `SpaceSim.join`. `role` comes from the just-consumed connection token. */
export async function loadMemberProfile(
  db: Db,
  spaceId: string,
  userId: string,
  role: Role,
): Promise<MemberProfile | null> {
  const [u] = await db
    .select({
      handle: users.handle,
      displayName: users.displayName,
      look: users.look,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!u || u.deletedAt) return null;
  const access = await db
    .select({ zoneId: zoneAccess.zoneId })
    .from(zoneAccess)
    .innerJoin(zones, eq(zones.id, zoneAccess.zoneId))
    .where(and(eq(zoneAccess.userId, userId), eq(zones.spaceId, spaceId)));
  const parsed = Look.safeParse({ ...defaultLook, ...(u.look as object) });
  return {
    userId,
    handle: u.handle,
    displayName: u.displayName,
    look: parsed.success ? parsed.data : defaultLook,
    role,
    zoneAccess: access.map((a) => a.zoneId),
    // TODO: saved position. No table stores it yet (spec/06), so every join spawns.
  };
}

/**
 * Current role of each of `userIds` that is still a member of the space and not banned. Anyone missing from the
 * result was removed or banned since they connected. Stand-in for the `member.*` BusEvents until Redis exists.
 */
export async function currentMembers(
  db: Db,
  spaceId: string,
  userIds: readonly string[],
): Promise<Map<string, Role>> {
  if (userIds.length === 0) return new Map();
  const [members, bans] = await Promise.all([
    db
      .select({ userId: spaceMembers.userId, role: spaceMembers.role })
      .from(spaceMembers)
      .where(and(eq(spaceMembers.spaceId, spaceId), inArray(spaceMembers.userId, [...userIds]))),
    db
      .select({ userId: spaceBans.userId })
      .from(spaceBans)
      .where(and(eq(spaceBans.spaceId, spaceId), inArray(spaceBans.userId, [...userIds]))),
  ]);
  const banned = new Set(bans.map((b) => b.userId));
  return new Map(members.filter((m) => !banned.has(m.userId)).map((m) => [m.userId, m.role as Role]));
}

export type DmVerdict = "ok" | "forbidden" | "not_found";

/**
 * spec/04 §9: DM blocked by the recipient's `UserSettings.privacy.dmFrom` -> forbidden.
 * Default `shared_spaces`. `following` = the recipient follows the sender.
 */
export async function checkDm(db: Db, senderId: string, recipientId: string): Promise<DmVerdict> {
  const [r] = await db
    .select({ deletedAt: users.deletedAt, settings: userSettings.settings })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, recipientId))
    .limit(1);
  if (!r || r.deletedAt) return "not_found";
  const dmFrom = (r.settings as { privacy?: { dmFrom?: string } } | null)?.privacy?.dmFrom ?? "shared_spaces";
  switch (dmFrom) {
    case "everyone":
      return "ok";
    case "shared_spaces": {
      const mine = alias(spaceMembers, "mine");
      const rows = await db
        .select({ spaceId: mine.spaceId })
        .from(mine)
        .innerJoin(spaceMembers, eq(spaceMembers.spaceId, mine.spaceId))
        .where(and(eq(mine.userId, senderId), eq(spaceMembers.userId, recipientId)))
        .limit(1);
      return rows.length > 0 ? "ok" : "forbidden";
    }
    case "following": {
      const rows = await db
        .select({ id: follows.id })
        .from(follows)
        .where(
          and(
            eq(follows.followerId, recipientId),
            eq(follows.targetKind, "user"),
            eq(follows.targetUserId, senderId),
          ),
        )
        .limit(1);
      return rows.length > 0 ? "ok" : "forbidden";
    }
    default:
      return "forbidden";
  }
}
