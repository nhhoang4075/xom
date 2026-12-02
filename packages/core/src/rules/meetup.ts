import { MEETUP } from "./limits.ts";

export type MeetupStatus = "upcoming" | "live" | "ended" | "cancelled";

export function meetupStatus(
  m: { startsAt: number; endsAt: number; cancelledAt: number | null },
  now: number,
): MeetupStatus {
  if (m.cancelledAt !== null) return "cancelled";
  if (now < m.startsAt) return "upcoming";
  if (now < m.endsAt) return "live";
  return "ended";
}

export function reminderAt(startsAt: number): number {
  return startsAt - MEETUP.reminderBeforeMs;
}

export function validDuration(startsAt: number, endsAt: number): boolean {
  const d = endsAt - startsAt;
  return d >= MEETUP.minDurationMs && d <= MEETUP.maxDurationMs;
}

export function overlaps(
  a: { startsAt: number; endsAt: number },
  b: { startsAt: number; endsAt: number },
): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

export function isAttendee(presentMs: number, startsAt: number, endsAt: number): boolean {
  const need = Math.min(MEETUP.attendanceMinMs, (endsAt - startsAt) * MEETUP.attendanceMinRatio);
  return presentMs >= need;
}

export function isOnTime(firstEnteredAt: number | null, startsAt: number, rsvpYes: boolean): boolean {
  if (!rsvpYes || firstEnteredAt === null) return false;
  return (
    firstEnteredAt >= startsAt - MEETUP.onTimeEarlyMs && firstEnteredAt <= startsAt + MEETUP.onTimeLateMs
  );
}
