import type { MentionMember, Role } from "@xom/core/rules";
import type { JoinParams } from "@xom/core/sim";
import { schema } from "@xom/db";
import { and, eq, inArray } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { lookOf } from "#src/users/look.ts";
import { mergeUserSettingsWithDefaults } from "#src/users/settings.ts";

const { users, userSettings, zones, zoneAccess, spaceMembers, spaceBans } = schema;

export type MemberProfile = Omit<JoinParams, "savedPosition" | "focusSession">;

export async function loadMemberProfile(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userId: string,
  role: Role,
): Promise<MemberProfile | null> {
  const { db } = deps;
  const [u] = await db
    .select({
      handle: users.handle,
      displayName: users.displayName,
      look: users.look,
      deletedAt: users.deletedAt,
      settings: userSettings.settings,
      settingsRevision: userSettings.version,
      settingsUpdatedAt: userSettings.updatedAt,
    })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(eq(users.id, userId))
    .limit(1);
  if (!u || u.deletedAt) return null;
  const access = (await loadZoneAccess(deps, spaceId, [userId])).get(userId) ?? [];
  return {
    userId,
    handle: u.handle,
    displayName: u.displayName,
    look: lookOf(userId, u.look),
    role,
    showFocusing: mergeUserSettingsWithDefaults(
      (u.settings ?? {}) as Record<string, unknown>,
      u.settingsRevision ?? 0,
      u.settingsUpdatedAt ?? new Date(),
    ).privacy.showFocusing,
    zoneAccess: access,
  };
}

export async function loadZoneAccess(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userIds: readonly string[],
): Promise<Map<string, string[]>> {
  const { db } = deps;
  const byUser = new Map<string, string[]>(userIds.map((userId) => [userId, []]));
  if (userIds.length === 0) return byUser;
  const rows = await db
    .select({ userId: zoneAccess.userId, zoneId: zoneAccess.zoneId })
    .from(zoneAccess)
    .innerJoin(zones, eq(zones.id, zoneAccess.zoneId))
    .where(and(eq(zones.spaceId, spaceId), inArray(zoneAccess.userId, [...userIds])));
  for (const row of rows) byUser.get(row.userId)?.push(row.zoneId);
  return byUser;
}

export async function currentMembers(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userIds: readonly string[],
): Promise<Map<string, Role>> {
  const { db } = deps;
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

export async function loadMentionMembers(
  deps: Pick<Deps, "db">,
  spaceId: string,
  userIds: readonly string[],
): Promise<Map<string, MentionMember>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const [members, access] = await Promise.all([
    currentMembers(deps, spaceId, ids),
    loadZoneAccess(deps, spaceId, ids),
  ]);
  return new Map(
    [...members].map(([userId, role]) => [userId, { role, zoneAccess: new Set(access.get(userId) ?? []) }]),
  );
}
