/**
 * Vòng đời sự kiện, có mặt, đúng giờ. Nguồn: spec/02-domain.md §4.4.
 */
import { MEETUP } from "./limits.ts";

/** Trạng thái suy ra từ giờ và `cancelledAt`; không lưu thành cột riêng. */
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

/** Hai sự kiện giữ chỗ cùng một zone không được chồng giờ. */
export function overlaps(
  a: { startsAt: number; endsAt: number },
  b: { startsAt: number; endsAt: number },
): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/** `presentMs` = tổng thời gian ở trong zone tổ chức trong [startsAt, endsAt]. */
export function isAttendee(presentMs: number, startsAt: number, endsAt: number): boolean {
  const need = Math.min(MEETUP.attendanceMinMs, (endsAt - startsAt) * MEETUP.attendanceMinRatio);
  return presentMs >= need;
}

/** Đúng giờ: RSVP "yes" và lần vào zone đầu tiên trong cửa sổ quanh giờ bắt đầu. */
export function isOnTime(firstEnteredAt: number | null, startsAt: number, rsvpYes: boolean): boolean {
  if (!rsvpYes || firstEnteredAt === null) return false;
  return (
    firstEnteredAt >= startsAt - MEETUP.onTimeEarlyMs && firstEnteredAt <= startsAt + MEETUP.onTimeLateMs
  );
}
