import type { MEETUP_KINDS } from "@xom/protocol";
import { MEETUP } from "./limits.ts";
import { DAY_MS, fromWallTime, wallTime } from "./time.ts";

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

export function canScheduleReminder(startsAt: number, now: number): boolean {
  return now <= reminderAt(startsAt) + MEETUP.reminderToleranceMs;
}

export function isReminderDue(startsAt: number, now: number): boolean {
  return now >= reminderAt(startsAt) - MEETUP.reminderToleranceMs && now < startsAt;
}

export function getsMeetupReminder(rsvp: {
  answer: "yes" | "maybe" | "no" | null;
  invited: boolean;
}): boolean {
  return rsvp.answer === "yes" || rsvp.answer === "maybe" || (rsvp.answer === null && rsvp.invited);
}

export function minutesUntilStart(startsAt: number, now: number): number {
  return Math.max(1, Math.round((startsAt - now) / 60_000));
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

const WEEKDAYS: readonly string[] = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];

export interface RepeatRule {
  freq: "daily" | "weekly" | "monthly";
  weekdays: readonly number[] | null;
  count: number | null;
  until: number | null;
}

export interface RepeatingTimes {
  startsAt: number;
  endsAt: number;
  rrule: string | null;
  timeZone: string;
}

export interface MeetupOccurrence {
  occurrence: string;
  startsAt: number;
  endsAt: number;
}

export interface MeetupDetails {
  title: string;
  description: string | null;
  kind: (typeof MEETUP_KINDS)[number];
  zoneId: string | null;
  reserveZone: boolean;
  createNotes: boolean;
}

export interface MeetupException extends Partial<MeetupDetails> {
  occurrence: string;
  startsAt?: number;
  endsAt?: number;
  cancelledAt?: number;
  timeSetAt?: number;
  kept?: boolean;
  skipped?: boolean;
}

export interface EffectiveOccurrence extends MeetupOccurrence, MeetupDetails {
  cancelledAt: number | null;
  timeSetAt?: number;
}

function parseUntil(value: string): number | null {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(value);
  if (!m) return null;
  const iso = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}.000Z`;
  const t = Date.parse(iso);
  return Number.isNaN(t) || new Date(t).toISOString() !== iso ? null : t;
}

export function parseRepeatRule(rrule: string): RepeatRule | null {
  const parts = new Map<string, string>();
  for (const part of rrule.split(";")) {
    const [key, value, extra] = part.split("=");
    if (!key || !value || extra !== undefined || parts.has(key)) return null;
    parts.set(key, value);
  }
  const rule: RepeatRule = { freq: "daily", weekdays: null, count: null, until: null };
  const freq = parts.get("FREQ");
  if (freq === "WEEKLY") rule.freq = "weekly";
  else if (freq === "MONTHLY") rule.freq = "monthly";
  else if (freq !== "DAILY") return null;
  if (parts.has("COUNT") && parts.has("UNTIL")) return null;

  for (const [key, value] of parts) {
    if (key === "FREQ") continue;
    if (key === "BYDAY" && rule.freq === "weekly") {
      const days = value.split(",").map((day) => WEEKDAYS.indexOf(day));
      if (days.includes(-1) || new Set(days).size !== days.length) return null;
      rule.weekdays = days;
    } else if (key === "COUNT") {
      if (!/^[1-9]\d?$/.test(value) || Number(value) > MEETUP.maxOccurrences) return null;
      rule.count = Number(value);
    } else if (key === "UNTIL") {
      rule.until = parseUntil(value);
      if (rule.until === null) return null;
    } else return null;
  }
  return rule;
}

function weekdayOf(day: number): number {
  return (((day + 3) % 7) + 7) % 7;
}

function* repeatDays(rule: RepeatRule, firstDay: number): Generator<number> {
  if (rule.freq === "monthly") {
    const first = new Date(firstDay * DAY_MS);
    const date = first.getUTCDate();
    for (let month = first.getUTCMonth(); ; month++) {
      const next = new Date(Date.UTC(first.getUTCFullYear(), month, date));
      if (next.getUTCDate() === date) yield next.getTime() / DAY_MS;
    }
  }
  const weekdays = rule.weekdays ?? [weekdayOf(firstDay)];
  for (let day = firstDay; ; day++) {
    if (rule.freq === "daily" || weekdays.includes(weekdayOf(day))) yield day;
  }
}

export function validRepeat(m: { startsAt: number; rrule: string; timeZone: string }): boolean {
  const rule = parseRepeatRule(m.rrule);
  if (!rule) return false;
  if (rule.until !== null && rule.until < m.startsAt) return false;
  const day = Math.floor(wallTime(m.startsAt, m.timeZone) / DAY_MS);
  return rule.weekdays === null || rule.weekdays.includes(weekdayOf(day));
}

export function expandOccurrences(m: RepeatingTimes): MeetupOccurrence[] {
  const firstWall = wallTime(m.startsAt, m.timeZone);
  const firstDay = Math.floor(firstWall / DAY_MS);
  const timeOfDay = firstWall - firstDay * DAY_MS;
  const keyOf = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);
  const out: MeetupOccurrence[] = [{ occurrence: keyOf(firstDay), startsAt: m.startsAt, endsAt: m.endsAt }];
  const rule = m.rrule === null ? null : parseRepeatRule(m.rrule);
  if (!rule) return out;

  const limit = rule.count ?? MEETUP.maxOccurrences;
  for (const day of repeatDays(rule, firstDay)) {
    if (out.length >= limit) break;
    if (day === firstDay) continue;
    const startsAt = fromWallTime(day * DAY_MS + timeOfDay, m.timeZone);
    if (rule.until !== null && startsAt > rule.until) break;
    out.push({ occurrence: keyOf(day), startsAt, endsAt: startsAt + (m.endsAt - m.startsAt) });
  }
  return out;
}

export function applyExceptions(
  occurrences: readonly MeetupOccurrence[],
  details: MeetupDetails,
  exceptions: readonly MeetupException[],
): EffectiveOccurrence[] {
  const { title, description, kind, zoneId, reserveZone, createNotes } = details;
  const byOccurrence = new Map(exceptions.map((exception) => [exception.occurrence, exception]));
  const dates = new Set(occurrences.map((occurrence) => occurrence.occurrence));
  const shared = { title, description, kind, zoneId, reserveZone, createNotes, cancelledAt: null };
  const effective = occurrences
    .filter((occurrence) => !byOccurrence.get(occurrence.occurrence)?.skipped)
    .map((occurrence) => {
      const { kept, skipped, ...changes } = byOccurrence.get(occurrence.occurrence) ?? {};
      return { ...shared, ...occurrence, ...changes };
    });
  const earlier = exceptions.flatMap(({ kept, skipped, startsAt, endsAt, ...exception }) =>
    kept && !dates.has(exception.occurrence) && startsAt !== undefined && endsAt !== undefined
      ? [{ ...shared, ...exception, startsAt, endsAt }]
      : [],
  );
  return [...earlier, ...effective].sort((a, b) => a.startsAt - b.startsAt);
}

export function endRepeatAt(rrule: string, until: number): string {
  const kept = rrule.split(";").filter((part) => !part.startsWith("COUNT=") && !part.startsWith("UNTIL="));
  const stamp = new Date(until).toISOString().replace(/\.\d{3}|[-:]/g, "");
  return [...kept, `UNTIL=${stamp}`].join(";");
}

export function hasOverlap(times: readonly { startsAt: number; endsAt: number }[]): boolean {
  const sorted = [...times].sort((a, b) => a.startsAt - b.startsAt);
  return sorted.some((time, index) => {
    const previous = sorted[index - 1];
    return previous !== undefined && overlaps(previous, time);
  });
}
