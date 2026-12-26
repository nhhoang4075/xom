import { DAY_MS, dayKey, dayStart } from "@xom/core/rules/time";
import type { Meetup } from "@xom/protocol";
import { zonedParts } from "./zoned-time.ts";

export type MeetupStatus = "upcoming" | "live" | "ended" | "cancelled";

export type DayGroup = { key: string; items: Meetup[] };

const dayNumber = (day: string) => Date.parse(day) / DAY_MS;
const dayAt = (number: number) => new Date(number * DAY_MS).toISOString().slice(0, 10);

function dayParts(day: string): { year: number; month: number; date: number; weekday: number } {
  const utc = new Date(day);
  return {
    year: utc.getUTCFullYear(),
    month: utc.getUTCMonth() + 1,
    date: utc.getUTCDate(),
    weekday: utc.getUTCDay(),
  };
}

export function addDays(day: string, delta: number): string {
  return dayAt(dayNumber(day) + delta);
}

export function startOfWeek(day: string): string {
  return addDays(day, -((dayParts(day).weekday + 6) % 7));
}

function daysRange(first: string, next: string, timeZone: string): { from: Date; to: Date } {
  return {
    from: new Date(dayStart(dayNumber(first), timeZone)),
    to: new Date(dayStart(dayNumber(next), timeZone)),
  };
}

export function weekRange(day: string, timeZone: string): { from: Date; to: Date } {
  const first = startOfWeek(day);
  return daysRange(first, addDays(first, 7), timeZone);
}

export function monthDays(day: string): string[] {
  const { year, month } = dayParts(day);
  const first = Date.UTC(year, month - 1, 1) / DAY_MS;
  return Array.from({ length: Date.UTC(year, month, 1) / DAY_MS - first }, (_, index) =>
    dayAt(first + index),
  );
}

export function monthRange(day: string, timeZone: string): { from: Date; to: Date } {
  const days = monthDays(day);
  const first = days[0] ?? day;
  return daysRange(first, addDays(first, days.length), timeZone);
}

export function shiftMonth(day: string, delta: number): string {
  const { year, month, date } = dayParts(day);
  const last = new Date(Date.UTC(year, month + delta, 0)).getUTCDate();
  return dayAt(Date.UTC(year, month - 1 + delta, Math.min(date, last)) / DAY_MS);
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

export function groupByDay(meetups: readonly Meetup[], timeZone: string): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  const sorted = [...meetups].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt));
  for (const meetup of sorted) {
    const key = dayKey(Date.parse(meetup.startsAt), timeZone);
    const group = groups.get(key);
    if (group) group.items.push(meetup);
    else groups.set(key, { key, items: [meetup] });
  }
  return [...groups.values()];
}

const WEEKDAYS = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"] as const;

function shortDate(day: string): string {
  const { month, date } = dayParts(day);
  return `${date}/${month}`;
}

export function monthLabel(day: string): string {
  const { year, month } = dayParts(day);
  return `Tháng ${month}/${year}`;
}

export function dayName(day: string): string {
  const { year, month, date, weekday } = dayParts(day);
  return `${WEEKDAYS[weekday]}, ngày ${date} tháng ${month} năm ${year}`;
}

export function dayLabel(day: string, today: string): string {
  const label = `${WEEKDAYS[dayParts(day).weekday]} ${shortDate(day)}`;
  if (day === today) return `Hôm nay · ${label}`;
  if (day === addDays(today, 1)) return `Ngày mai · ${label}`;
  return label;
}

export function weekLabel(day: string): string {
  const first = startOfWeek(day);
  return `${shortDate(first)} – ${shortDate(addDays(first, 6))}`;
}

export function dateLabel(iso: string, timeZone: string): string {
  const day = dayKey(Date.parse(iso), timeZone);
  return `${WEEKDAYS[dayParts(day).weekday]}, ${shortDate(day)}`;
}

export function timeRange(
  meetup: { startsAt: string | number; endsAt: string | number },
  timeZone: string,
): string {
  const clock = (at: string | number) => zonedParts(new Date(at).getTime(), timeZone).time;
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
