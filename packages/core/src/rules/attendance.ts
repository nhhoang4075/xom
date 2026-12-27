import { MEETUP_HOSTED_MIN_ATTENDEES } from "./economy.ts";
import { GATHERING_CHECK_WINDOW_MS } from "./gathering.ts";
import { MEETUP } from "./limits.ts";
import { isAttendee, isOnTime } from "./meetup.ts";

export const MEETUP_REWARD_WINDOW_MS = GATHERING_CHECK_WINDOW_MS;

export interface PresenceInterval {
  enteredAt: number;
  leftAt: number;
}

export interface MeetupPresence {
  firstEnteredAt: number;
  presentMs: number;
  onTime: boolean;
}

export function arrivalWindowStart(startsAt: number): number {
  return startsAt - MEETUP.onTimeEarlyMs;
}

function visitsDuring(
  visits: readonly PresenceInterval[],
  { startsAt, endsAt }: { startsAt: number; endsAt: number },
): PresenceInterval[] {
  return visits.filter(
    ({ enteredAt, leftAt }) => leftAt > arrivalWindowStart(startsAt) && enteredAt < endsAt,
  );
}

export function cameOnTime(
  visits: readonly PresenceInterval[],
  occurrence: { startsAt: number; endsAt: number },
  rsvpYes: boolean,
): boolean {
  const entries = visitsDuring(visits, occurrence).map(({ enteredAt }) => enteredAt);
  return entries.length > 0 && isOnTime(Math.min(...entries), occurrence.startsAt, rsvpYes);
}

export function hostEarnsReward(attendeeIds: readonly string[], hostId: string): boolean {
  return new Set(attendeeIds.filter((userId) => userId !== hostId)).size >= MEETUP_HOSTED_MIN_ATTENDEES;
}

export function meetupPresence(
  visits: readonly PresenceInterval[],
  occurrence: { startsAt: number; endsAt: number },
  rsvpYes: boolean,
): MeetupPresence | null {
  const { startsAt, endsAt } = occurrence;
  let firstEnteredAt = Number.POSITIVE_INFINITY;
  let presentMs = 0;
  const during = visitsDuring(visits, occurrence).sort((a, b) => a.enteredAt - b.enteredAt);
  let coveredUntil = startsAt;
  for (const { enteredAt, leftAt } of during) {
    firstEnteredAt = Math.min(firstEnteredAt, enteredAt);
    const end = Math.min(leftAt, endsAt);
    presentMs += Math.max(0, end - Math.max(coveredUntil, enteredAt, startsAt));
    coveredUntil = Math.max(coveredUntil, end);
  }
  if (!isAttendee(presentMs, startsAt, endsAt)) return null;
  return { firstEnteredAt, presentMs, onTime: cameOnTime(visits, occurrence, rsvpYes) };
}
