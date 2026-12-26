export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      calendar: "gregory",
      numberingSystem: "latn",
      year: "numeric",
      month: "numeric",
      day: "numeric",
    });
    formatters.set(tz, f);
  }
  return f;
}

export function dayIndex(t: number, tz: string): number {
  let y = 1970;
  let m = 1;
  let d = 1;
  for (const p of formatterFor(tz).formatToParts(t)) {
    if (p.type === "year") y = Number(p.value);
    else if (p.type === "month") m = Number(p.value);
    else if (p.type === "day") d = Number(p.value);
  }
  const utc = new Date(0);
  utc.setUTCFullYear(y, m - 1, d);
  return Math.floor(utc.getTime() / DAY_MS);
}

export function dayStart(day: number, tz: string): number {
  let lo = day * DAY_MS - DAY_MS;
  let hi = day * DAY_MS + DAY_MS;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (dayIndex(mid, tz) >= day) hi = mid;
    else lo = mid;
  }
  return hi;
}

export function dayKey(t: number, tz: string): string {
  return dayKeyOfDay(dayIndex(t, tz));
}

export function weekIndexOfDay(day: number): number {
  return Math.floor((day + 3) / 7);
}

export function weekIndex(t: number, tz: string): number {
  return weekIndexOfDay(dayIndex(t, tz));
}

export function weekStartDay(day: number): number {
  return weekIndexOfDay(day) * 7 - 3;
}

export function dayKeyOfDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

export interface DaySlice {
  day: number;
  from: number;
  to: number;
}

export function splitByDay(from: number, to: number, tz: string): DaySlice[] {
  const out: DaySlice[] = [];
  let cur = from;
  while (cur < to) {
    const day = dayIndex(cur, tz);
    const end = Math.min(to, dayStart(day + 1, tz));
    out.push({ day, from: cur, to: end });
    cur = end;
  }
  return out;
}

const wallFormatters = new Map<string, Intl.DateTimeFormat>();

export function wallTime(t: number, tz: string): number {
  let f = wallFormatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      calendar: "gregory",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    wallFormatters.set(tz, f);
  }
  const parts = new Map(f.formatToParts(t).map((p) => [p.type, Number(p.value)]));
  const at = (type: Intl.DateTimeFormatPartTypes) => parts.get(type) ?? 0;
  const seconds = Date.UTC(at("year"), at("month") - 1, at("day"), at("hour"), at("minute"), at("second"));
  return seconds + (t - Math.floor(t / 1000) * 1000);
}

export function fromWallTime(wall: number, tz: string): number {
  const offsetAt = (t: number) => wallTime(t, tz) - t;
  const before = wall - offsetAt(wall - DAY_MS);
  if (wallTime(before, tz) === wall) return before;
  const after = wall - offsetAt(wall + DAY_MS);
  return wallTime(after, tz) === wall ? after : before;
}
