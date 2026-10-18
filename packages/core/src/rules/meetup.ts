/**
 * Vòng đời sự kiện, có mặt, đúng giờ. Nguồn: spec/02-domain.md §4.4.
 */
import { MEETUP } from "./limits.ts";

/** Trạng thái sự kiện suy ra từ giờ và `cancelledAt`, không lưu thành cột riêng: `upcoming` (sắp diễn ra), `live` (đang diễn ra), `ended` (đã xong), `cancelled` (đã huỷ). */
export type MeetupStatus = "upcoming" | "live" | "ended" | "cancelled";

/** Tính {@link MeetupStatus} của sự kiện tại `now` (epoch ms). Đã huỷ thì luôn `cancelled`. */
export function meetupStatus(
  m: { startsAt: number; endsAt: number; cancelledAt: number | null },
  now: number,
): MeetupStatus {
  if (m.cancelledAt !== null) return "cancelled";
  if (now < m.startsAt) return "upcoming";
  if (now < m.endsAt) return "live";
  return "ended";
}

/** Lúc worker nhắc lịch (epoch ms) = giờ bắt đầu trừ `MEETUP.reminderBeforeMs` (10 phút). */
export function reminderAt(startsAt: number): number {
  return startsAt - MEETUP.reminderBeforeMs;
}

/** Thời lượng sự kiện (`endsAt - startsAt`, ms) có nằm trong [`MEETUP.minDurationMs`, `MEETUP.maxDurationMs`] không. */
export function validDuration(startsAt: number, endsAt: number): boolean {
  const d = endsAt - startsAt;
  return d >= MEETUP.minDurationMs && d <= MEETUP.maxDurationMs;
}

/** Hai khoảng giờ sự kiện có chồng nhau không. Hai sự kiện giữ chỗ cùng một zone không được chồng giờ. */
export function overlaps(
  a: { startsAt: number; endsAt: number },
  b: { startsAt: number; endsAt: number },
): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

/** Có tính là "có mặt" (Attendance) không: `presentMs` (tổng ms ở trong zone tổ chức trong [startsAt, endsAt]) phải đạt min(10 phút, 50% thời lượng) (đề xuất). */
export function isAttendee(presentMs: number, startsAt: number, endsAt: number): boolean {
  const need = Math.min(MEETUP.attendanceMinMs, (endsAt - startsAt) * MEETUP.attendanceMinRatio);
  return presentMs >= need;
}

/** Có tính là "đến đúng giờ" không: phải RSVP `yes` và lần vào zone đầu tiên (`firstEnteredAt`, epoch ms) nằm trong [bắt đầu - 10 phút, bắt đầu + 5 phút] (đề xuất). */
export function isOnTime(firstEnteredAt: number | null, startsAt: number, rsvpYes: boolean): boolean {
  if (!rsvpYes || firstEnteredAt === null) return false;
  return (
    firstEnteredAt >= startsAt - MEETUP.onTimeEarlyMs && firstEnteredAt <= startsAt + MEETUP.onTimeLateMs
  );
}
