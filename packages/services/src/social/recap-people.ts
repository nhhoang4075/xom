import { schema } from "@xom/db";
import type { UserSummary } from "@xom/protocol";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { toUserSummary } from "#src/users/profile.ts";
import { mergeUserSettingsWithDefaults } from "#src/users/settings.ts";

const { postParticipants, posts, users, userSettings } = schema;

const appearsInRecaps = (settings: Record<string, unknown> | null) =>
  mergeUserSettingsWithDefaults(settings, 0, new Date(0)).privacy.appearInRecaps;

export async function recapPeople(
  deps: Pick<Deps, "db">,
  userIds: readonly string[],
  viewerId: string | null,
): Promise<UserSummary[]> {
  if (userIds.length === 0) return [];
  const rows = await deps.db
    .select({ user: users, settings: userSettings.settings })
    .from(users)
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(inArray(users.id, [...userIds]), isNull(users.deletedAt)))
    .orderBy(asc(users.displayName), asc(users.id));
  return rows
    .filter(({ user, settings }) => user.id === viewerId || appearsInRecaps(settings))
    .map(({ user }) => toUserSummary(user));
}

export async function participantsByPost(
  deps: Pick<Deps, "db">,
  postIds: readonly string[],
): Promise<Map<string, UserSummary[]>> {
  if (postIds.length === 0) return new Map();
  const rows = await deps.db
    .select({ postId: postParticipants.postId, user: users, settings: userSettings.settings })
    .from(postParticipants)
    .innerJoin(users, eq(users.id, postParticipants.userId))
    .leftJoin(userSettings, eq(userSettings.userId, users.id))
    .where(and(inArray(postParticipants.postId, [...postIds]), isNull(users.deletedAt)))
    .orderBy(asc(users.displayName), asc(users.id));
  const byPost = new Map<string, UserSummary[]>();
  for (const { postId, user, settings } of rows) {
    if (!appearsInRecaps(settings)) continue;
    byPost.set(postId, [...(byPost.get(postId) ?? []), toUserSummary(user)]);
  }
  return byPost;
}

export async function namedInPostCondition(deps: Pick<Deps, "db">, userId: string) {
  const [row] = await deps.db
    .select({ settings: userSettings.settings })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  if (!appearsInRecaps(row?.settings ?? null)) return undefined;
  return sql`EXISTS (SELECT 1 FROM ${postParticipants} pp WHERE pp.post_id = ${posts.id} AND pp.user_id = ${userId})`;
}
