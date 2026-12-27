import { DAY_MS, fromWallTime, wallTime } from "@xom/core/rules/time";
import type { Space, UserSettings } from "@xom/protocol";

export const DEFAULT_TIME_ZONE = "Asia/Ho_Chi_Minh";

export function calendarTimeZone(
  space: Pick<Space, "timezone"> | null,
  settings: Pick<UserSettings, "timeZone"> | undefined,
): string {
  return space?.timezone ?? settings?.timeZone ?? DEFAULT_TIME_ZONE;
}

export function zonedParts(instant: number, timeZone: string): { date: string; time: string } {
  const wall = new Date(wallTime(instant, timeZone)).toISOString();
  return { date: wall.slice(0, 10), time: wall.slice(11, 16) };
}

export function zonedInstant(date: string, time: string, timeZone: string): Date | null {
  const wall = Date.parse(`${date}T${time}:00.000Z`);
  return Number.isNaN(wall) ? null : new Date(fromWallTime(wall, timeZone));
}

export function meetupEnd(date: string, from: string, to: string, timeZone: string): Date | null {
  const start = Date.parse(date);
  if (Number.isNaN(start)) return null;
  const endDate = to <= from ? new Date(start + DAY_MS).toISOString().slice(0, 10) : date;
  return zonedInstant(endDate, to, timeZone);
}
