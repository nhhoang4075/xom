import { MEETUP } from "./limits.ts";
import { isAttendee, isOnTime } from "./meetup.ts";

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

export function meetupPresence(
  visits: readonly PresenceInterval[],
  occurrence: { startsAt: number; endsAt: number },
  rsvpYes: boolean,
): MeetupPresence | null {
  const { startsAt, endsAt } = occurrence;
  let firstEnteredAt = Number.POSITIVE_INFINITY;
  let presentMs = 0;
  for (const { enteredAt, leftAt } of visits) {
    if (leftAt <= arrivalWindowStart(startsAt) || enteredAt >= endsAt) continue;
    firstEnteredAt = Math.min(firstEnteredAt, enteredAt);
    presentMs += Math.max(0, Math.min(leftAt, endsAt) - Math.max(enteredAt, startsAt));
  }
  if (!isAttendee(presentMs, startsAt, endsAt)) return null;
  return { firstEnteredAt, presentMs, onTime: isOnTime(firstEnteredAt, startsAt, rsvpYes) };
}
