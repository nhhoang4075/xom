import {
  cameOnTime,
  dayKey,
  hostEarnsReward,
  MEETUP_REWARD_WINDOW_MS,
  REWARD_RULES,
  rewardIdempotencyKey,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, inArray } from "drizzle-orm";
import { loadMeetupVisits } from "#src/calendar/meetup-attendance.ts";
import { applyCappedReward, type RewardEngineDeps } from "#src/economy/reward-engine.ts";

const { meetupAttendance, meetups, spaceMembers } = schema;

type MeetupEnded = Extract<BusEvent, { type: "meetup.ended" }>;

export async function rewardMeetup(deps: RewardEngineDeps, event: MeetupEnded): Promise<void> {
  const { meetupId, hostId, zoneId } = event.data;
  const occurrence = { startsAt: event.data.startsAt, endsAt: event.data.endsAt };
  const startsAt = new Date(occurrence.startsAt);
  const endsAt = new Date(occurrence.endsAt);
  if (zoneId === null) return;
  const [meetup] = await deps.db
    .select({ spaceId: meetups.spaceId, timezone: meetups.timezone })
    .from(meetups)
    .where(
      and(
        eq(meetups.id, meetupId),
        eq(meetups.zoneId, zoneId),
        eq(meetups.reserveZone, true),
        eq(meetups.startsAt, startsAt),
        eq(meetups.endsAt, endsAt),
      ),
    )
    .limit(1);
  if (!meetup) return;

  const [{ byUser, saidYes }, attendees] = await Promise.all([
    loadMeetupVisits(deps, { meetupId, zoneId, startsAt, endsAt }),
    deps.db
      .select({ userId: meetupAttendance.userId })
      .from(meetupAttendance)
      .where(and(eq(meetupAttendance.meetupId, meetupId), eq(meetupAttendance.occurrenceStartsAt, startsAt))),
  ]);
  const rewards: { userId: string; reason: "meetup_on_time" | "meetup_hosted" }[] = [...byUser]
    .filter(([userId, visits]) => cameOnTime(visits, occurrence, saidYes.has(userId)))
    .map(([userId]) => ({ userId, reason: "meetup_on_time" }));
  const attendeeIds = attendees.map(({ userId }) => userId);
  if (hostEarnsReward(attendeeIds, hostId)) rewards.push({ userId: hostId, reason: "meetup_hosted" });
  if (rewards.length === 0) return;

  const members = await deps.db
    .select({ userId: spaceMembers.userId, role: spaceMembers.role })
    .from(spaceMembers)
    .where(
      and(
        eq(spaceMembers.spaceId, meetup.spaceId),
        inArray(
          spaceMembers.userId,
          rewards.map(({ userId }) => userId),
        ),
      ),
    );
  const eligible = new Set(members.filter(({ role }) => role !== "guest").map(({ userId }) => userId));
  const occurrenceDate = dayKey(occurrence.startsAt, meetup.timezone);
  for (const { userId, reason } of rewards) {
    await applyCappedReward(deps, {
      userId,
      spaceId: meetup.spaceId,
      reason,
      amount: REWARD_RULES[reason].coins ?? 0,
      idempotencyKey: rewardIdempotencyKey(reason, `${meetupId}:${occurrenceDate}`, userId),
      sourceBusEventId: event.busEventId,
      atMs: occurrence.endsAt,
      expiresAtMs: occurrence.endsAt + MEETUP_REWARD_WINDOW_MS,
      recoveryOnly: !eligible.has(userId),
      refKind: "meetup",
      refId: meetupId,
    });
  }
}
