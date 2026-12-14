import {
  DAY_MS,
  dayKey,
  focusMinutesByDay,
  focusReward,
  isNewAccount,
  rewardIdempotencyKey,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, gt, isNull, lte, ne } from "drizzle-orm";
import { applyCappedReward, type RewardEngineDeps } from "#src/economy/reward-engine.ts";
import { readReward } from "#src/economy/rewards.ts";
import { effectiveRewardTimeZone } from "#src/users/reward-time-zone.ts";
import { mergeUserSettingsWithDefaults } from "#src/users/settings.ts";

const { focusSessions, spaceMembers, users, userSettings } = schema;

type FocusSession = typeof focusSessions.$inferSelect;
type FocusEnded = Extract<BusEvent, { type: "focus.ended" }>;

function focusSessionWork(row: FocusSession, timeZoneAt: (at: number) => string) {
  const from = row.startedAt.getTime();
  return focusMinutesByDay({
    segments: row.rhythmSegments ?? [{ rhythm: row.rhythm, anchorAt: from, startedAt: from }],
    from,
    to: row.endedAt?.getTime() ?? from,
    timeZoneAt,
  });
}

export async function rewardFocusSession(deps: RewardEngineDeps, event: FocusEnded): Promise<void> {
  const { focusSessionId, userId } = event.data;
  const [source] = await deps.db
    .select({
      session: focusSessions,
      accountCreatedAt: users.createdAt,
      settings: userSettings.settings,
      role: spaceMembers.role,
    })
    .from(focusSessions)
    .innerJoin(users, and(eq(focusSessions.userId, users.id), isNull(users.deletedAt)))
    .leftJoin(
      spaceMembers,
      and(eq(spaceMembers.spaceId, focusSessions.spaceId), eq(spaceMembers.userId, focusSessions.userId)),
    )
    .leftJoin(userSettings, eq(userSettings.userId, focusSessions.userId))
    .where(and(eq(focusSessions.id, focusSessionId), eq(focusSessions.userId, userId)))
    .limit(1);
  if (!source?.session.endedAt) return;
  const eligible = source.role !== null && source.role !== "guest";

  const startedAt = source.session.startedAt;
  const settings = source.settings ?? {};
  const timeZone = mergeUserSettingsWithDefaults(settings, 0, source.accountCreatedAt).timeZone;
  const timeZoneAt = (at: number) => effectiveRewardTimeZone(settings, timeZone, at);
  const slices = focusSessionWork(source.session, timeZoneAt);
  if (slices.length === 0) return;

  // The daily curve belongs to the user, not their current memberships.
  // Prior completed sessions count toward it even if the user has since left the space.
  const earlier = await deps.db
    .select({ session: focusSessions })
    .from(focusSessions)
    .where(
      and(
        eq(focusSessions.userId, userId),
        ne(focusSessions.id, focusSessionId),
        gt(focusSessions.endedAt, new Date(startedAt.getTime() - 3 * DAY_MS)),
        lte(focusSessions.endedAt, startedAt),
      ),
    );

  const previousMinutes = new Map<number, number>();
  for (const { session } of earlier) {
    for (const { day, minutes } of focusSessionWork(session, timeZoneAt)) {
      previousMinutes.set(day, (previousMinutes.get(day) ?? 0) + minutes);
    }
  }

  const key = rewardIdempotencyKey("focus", focusSessionId, userId);
  for (const { day, minutes, atMs } of slices) {
    const amount = focusReward({
      minutesBeforeToday: previousMinutes.get(day) ?? 0,
      minutes,
      newAccount: isNewAccount(source.accountCreatedAt.getTime(), atMs),
    });
    const idempotencyKey = slices.length > 1 ? `${key}:${dayKey(atMs, timeZoneAt(atMs))}` : key;
    if (!eligible && !(await readReward(deps.db, idempotencyKey))) continue;
    await applyCappedReward(deps, {
      userId,
      spaceId: source.session.spaceId,
      reason: "focus",
      amount,
      idempotencyKey,
      sourceBusEventId: event.busEventId,
      atMs,
      refKind: "focus_session",
      refId: focusSessionId,
    });
  }
}
