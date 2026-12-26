import type { Meetup } from "@xom/protocol";

export type MeetupStatus = "upcoming" | "live" | "ended" | "cancelled";

export type DayGroup = { key: string; date: Date; items: Meetup[] };

const DAY_MS = 86_400_000;

export function startOfWeek(now: Date): Date {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = (day.getDay() + 6) % 7;
  return new Date(day.getFullYear(), day.getMonth(), day.getDate() - offset);
}

export function weekRange(now: Date, weekOffset = 0): { from: Date; to: Date } {
  const start = startOfWeek(now);
  const from = new Date(start.getFullYear(), start.getMonth(), start.getDate() + weekOffset * 7);
  const to = new Date(from.getFullYear(), from.getMonth(), from.getDate() + 7);
  return { from, to };
}

export function monthRange(date: Date): { from: Date; to: Date } {
  const year = date.getFullYear();
  const month = date.getMonth();
  return { from: new Date(year, month, 1), to: new Date(year, month + 1, 1) };
}

export function shiftMonth(date: Date, delta: number): Date {
  const year = date.getFullYear();
  const month = date.getMonth() + delta;
  const last = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(date.getDate(), last));
}

export function meetupStatus(meetup: Meetup, now: number): MeetupStatus {
  if (meetup.cancelledAt) return "cancelled";
  if (now < Date.parse(meetup.startsAt)) return "upcoming";
  if (now < Date.parse(meetup.endsAt)) return "live";
  return "ended";
}

export function occurrenceKey(meetup: Pick<Meetup, "meetupId" | "occurrence">): string {
  return `${meetup.meetupId}:${meetup.occurrence}`;
}

export function replaceMeetup(items: readonly Meetup[], updated: Meetup): Meetup[] {
  return items.map((item) => {
    if (item.meetupId !== updated.meetupId) return item;
    if (item.rrule === null) return updated;
    return { ...item, rsvpCounts: updated.rsvpCounts, myRsvp: updated.myRsvp };
  });
}

export function dayKey(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function groupByDay(meetups: readonly Meetup[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  const sorted = [...meetups].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (const meetup of sorted) {
    const start = new Date(meetup.startsAt);
    const key = dayKey(start);
    const group = groups.get(key);
    if (group) group.items.push(meetup);
    else
      groups.set(key, {
        key,
        date: new Date(start.getFullYear(), start.getMonth(), start.getDate()),
        items: [meetup],
      });
  }
  return [...groups.values()];
}

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"] as const;

export function dayLabel(date: Date, now: Date): string {
  const label = `${WEEKDAYS[date.getDay()]} ${date.getDate()}/${date.getMonth() + 1}`;
  const diff = Math.round(
    (Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) -
      Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) /
      DAY_MS,
  );
  if (diff === 0) return `Hôm nay · ${label}`;
  if (diff === 1) return `Ngày mai · ${label}`;
  return label;
}

export function weekLabel(from: Date, to: Date): string {
  const last = new Date(to.getFullYear(), to.getMonth(), to.getDate() - 1);
  return `${from.getDate()}/${from.getMonth() + 1} – ${last.getDate()}/${last.getMonth() + 1}`;
}

function clock(iso: string): string {
  const date = new Date(iso);
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
}

export function timeRange(meetup: Pick<Meetup, "startsAt" | "endsAt">): string {
  return `${clock(meetup.startsAt)}–${clock(meetup.endsAt)}`;
}

export function repeatLabel(rrule: string | null): string | null {
  if (!rrule) return null;
  if (rrule.includes("FREQ=DAILY")) return "Lặp hằng ngày";
  if (rrule.includes("FREQ=WEEKLY")) return "Lặp hằng tuần";
  if (rrule.includes("FREQ=MONTHLY")) return "Lặp hằng tháng";
  return "Lặp lại";
}

export type Repeat = "none" | "daily" | "weekly" | "monthly";

export function rruleOf(repeat: Repeat): string | null {
  if (repeat === "daily") return "FREQ=DAILY";
  if (repeat === "weekly") return "FREQ=WEEKLY";
  if (repeat === "monthly") return "FREQ=MONTHLY";
  return null;
}

export function repeatOf(rrule: string | null): Repeat {
  if (rrule?.includes("FREQ=DAILY")) return "daily";
  if (rrule?.includes("FREQ=WEEKLY")) return "weekly";
  if (rrule?.includes("FREQ=MONTHLY")) return "monthly";
  return "none";
}

export function localDateTime(date: string, time: string): Date {
  const [year = 0, month = 1, day = 1] = date.split("-").map(Number);
  const [hour = 0, minute = 0] = time.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute);
}
