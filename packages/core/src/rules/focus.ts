import type { FOCUS_END_REASONS, RHYTHM_PHASES, RHYTHMS } from "@xom/protocol/enums";
import { dayIndex, dayStart, HOUR_MS, MINUTE_MS, weekStartDay } from "./time.ts";

export type Rhythm = (typeof RHYTHMS)[number];
export type RhythmPhase = (typeof RHYTHM_PHASES)[number];
export type FocusEndReason = (typeof FOCUS_END_REASONS)[number];

export const FOCUS_CHECK_INTERVAL_MS = 60 * MINUTE_MS;
export const FOCUS_CHECK_TIMEOUT_MS = 10 * MINUTE_MS;
export const FOCUS_DISCONNECT_GRACE_MS = 2 * MINUTE_MS;
export const FOCUS_MAX_MS = 12 * HOUR_MS;
export const TREE_MIN_MINUTES = 25;

export const RHYTHM_SPECS: Record<Exclude<Rhythm, "free">, { workMs: number; breakMs: number }> = {
  "25_5": { workMs: 25 * MINUTE_MS, breakMs: 5 * MINUTE_MS },
  "50_10": { workMs: 50 * MINUTE_MS, breakMs: 10 * MINUTE_MS },
};

export interface PhaseInfo {
  phase: RhythmPhase;
  cycle: number;
  phaseEndsAt: number;
}

export function rhythmPhaseAt(rhythm: Rhythm, anchor: number, t: number): PhaseInfo {
  if (rhythm === "free") return { phase: "work", cycle: 0, phaseEndsAt: Number.POSITIVE_INFINITY };
  const { workMs, breakMs } = RHYTHM_SPECS[rhythm];
  const cycleMs = workMs + breakMs;
  const elapsed = Math.max(0, t - anchor);
  const cycle = Math.floor(elapsed / cycleMs);
  const inCycle = elapsed - cycle * cycleMs;
  const cycleStart = anchor + cycle * cycleMs;
  return inCycle < workMs
    ? { phase: "work", cycle, phaseEndsAt: cycleStart + workMs }
    : { phase: "break", cycle, phaseEndsAt: cycleStart + cycleMs };
}

export function workMsBetween(rhythm: Rhythm, anchor: number, from: number, to: number): number {
  if (to <= from) return 0;
  if (rhythm === "free") return to - from;
  const { workMs, breakMs } = RHYTHM_SPECS[rhythm];
  const cycleMs = workMs + breakMs;
  const workUntil = (t: number): number => {
    const e = Math.max(0, t - anchor);
    const c = Math.floor(e / cycleMs);
    return c * workMs + Math.min(workMs, e - c * cycleMs);
  };
  return workUntil(to) - workUntil(from);
}

export interface FocusRhythmSegment {
  rhythm: Rhythm;
  anchorAt: number;
  startedAt: number;
}

export function focusWorkSeconds(segments: readonly FocusRhythmSegment[], endedAt: number): number {
  const workMs = segments.reduce((total, segment, index) => {
    const end = Math.min(endedAt, segments[index + 1]?.startedAt ?? endedAt);
    return total + workMsBetween(segment.rhythm, segment.anchorAt, segment.startedAt, end);
  }, 0);
  return Math.floor(workMs / 1000);
}

type FocusMinuteWindow = { from: number; to: number };

export function focusMinutesByDay(
  input: FocusMinuteWindow &
    (
      | { rhythm: Rhythm; anchor: number; tz: string }
      | { segments: readonly FocusRhythmSegment[]; timeZoneAt: (at: number) => string }
    ),
): { day: number; minutes: number; atMs: number }[] {
  const segments =
    "segments" in input
      ? input.segments
      : [{ rhythm: input.rhythm, anchorAt: input.anchor, startedAt: input.from }];
  const timeZoneAt = "timeZoneAt" in input ? input.timeZoneAt : () => input.tz;
  const result = new Map<number, { day: number; workMs: number; atMs: number }>();
  for (let from = input.from; from < input.to; ) {
    const timeZone = timeZoneAt(from);
    const day = dayIndex(from, timeZone);
    const to = Math.min(input.to, dayStart(day + 1, timeZone));
    const workMs = segments.reduce((total, segment, index) => {
      const start = Math.max(from, segment.startedAt);
      const end = Math.min(to, segments[index + 1]?.startedAt ?? to);
      return total + workMsBetween(segment.rhythm, segment.anchorAt, start, end);
    }, 0);
    result.set(day, { day, workMs: (result.get(day)?.workMs ?? 0) + workMs, atMs: to - 1 });
    from = to;
  }
  return [...result.values()].map(({ day, workMs, atMs }) => ({ day, minutes: workMs / MINUTE_MS, atMs }));
}

export interface FocusStatsByDay {
  todayMinutes: number;
  weekMinutes: number;
  daily: { day: number; minutes: number }[];
}

export function focusStatsFirstDay(today: number, days: number): number {
  return Math.min(today - days + 1, weekStartDay(today));
}

export function focusStatsByDay(
  slices: readonly { day: number; minutes: number }[],
  today: number,
  days: number,
): FocusStatsByDay {
  const exact = new Map<number, number>();
  for (const { day, minutes } of slices) exact.set(day, (exact.get(day) ?? 0) + minutes);
  const wholeMinutes = (day: number) => Math.floor(Math.round((exact.get(day) ?? 0) * MINUTE_MS) / MINUTE_MS);
  const range = (first: number) =>
    Array.from({ length: today - first + 1 }, (_, index) => ({
      day: first + index,
      minutes: wholeMinutes(first + index),
    }));
  return {
    todayMinutes: wholeMinutes(today),
    weekMinutes: range(weekStartDay(today)).reduce((total, { minutes }) => total + minutes, 0),
    daily: range(today - days + 1),
  };
}

export type FocusState =
  | { status: "active"; startedAt: number; lastConfirmedAt: number }
  | { status: "checking"; startedAt: number; lastConfirmedAt: number; checkSentAt: number }
  | {
      status: "disconnected";
      startedAt: number;
      lastConfirmedAt: number;
      disconnectedAt: number;
      checkSentAt: number | null;
    }
  | { status: "ended"; startedAt: number; endedAt: number; endReason: FocusEndReason };

export type FocusEvent =
  | { type: "answer"; t: number }
  | { type: "stop"; t: number }
  | { type: "disconnect"; t: number }
  | { type: "reconnect"; t: number }
  | { type: "replaced"; t: number };

export function startFocus(t: number): FocusState {
  return { status: "active", startedAt: t, lastConfirmedAt: t };
}

export function focusNextDeadline(s: FocusState): number | null {
  switch (s.status) {
    case "active":
      return Math.min(s.lastConfirmedAt + FOCUS_CHECK_INTERVAL_MS, s.startedAt + FOCUS_MAX_MS);
    case "checking":
      return Math.min(s.checkSentAt + FOCUS_CHECK_TIMEOUT_MS, s.startedAt + FOCUS_MAX_MS);
    case "disconnected":
      return s.disconnectedAt + FOCUS_DISCONNECT_GRACE_MS;
    case "ended":
      return null;
  }
}

export function focusCheckPending(s: FocusState): boolean {
  return s.status === "checking" || (s.status === "disconnected" && s.checkSentAt !== null);
}

export function focusAdvance(s: FocusState, now: number): FocusState {
  let cur = s;
  for (let i = 0; i < 4; i++) {
    const next = advanceOnce(cur, now);
    if (next === cur) return cur;
    cur = next;
  }
  return cur;
}

function advanceOnce(s: FocusState, now: number): FocusState {
  if (s.status === "ended") return s;
  const maxAt = s.startedAt + FOCUS_MAX_MS;
  if (s.status === "disconnected") {
    if (now > s.disconnectedAt + FOCUS_DISCONNECT_GRACE_MS) {
      const end = s.checkSentAt !== null ? Math.min(s.disconnectedAt, s.lastConfirmedAt) : s.disconnectedAt;
      return {
        status: "ended",
        startedAt: s.startedAt,
        endedAt: Math.min(end, maxAt),
        endReason: "disconnected",
      };
    }
    return s;
  }
  if (s.status === "active") {
    if (now >= maxAt && maxAt <= s.lastConfirmedAt + FOCUS_CHECK_INTERVAL_MS)
      return { status: "ended", startedAt: s.startedAt, endedAt: maxAt, endReason: "stopped" };
    const due = s.lastConfirmedAt + FOCUS_CHECK_INTERVAL_MS;
    if (now >= due)
      return {
        status: "checking",
        startedAt: s.startedAt,
        lastConfirmedAt: s.lastConfirmedAt,
        checkSentAt: due,
      };
    return s;
  }
  if (now >= s.checkSentAt + FOCUS_CHECK_TIMEOUT_MS)
    return { status: "ended", startedAt: s.startedAt, endedAt: s.lastConfirmedAt, endReason: "check_missed" };
  return s;
}

export function focusApply(state: FocusState, e: FocusEvent): FocusState {
  const s = focusAdvance(state, e.t);
  if (s.status === "ended") return s;
  switch (e.type) {
    case "answer":
      if (s.status !== "disconnected" && e.t >= s.startedAt + FOCUS_MAX_MS)
        return {
          status: "ended",
          startedAt: s.startedAt,
          endedAt: s.startedAt + FOCUS_MAX_MS,
          endReason: "stopped",
        };
      if (s.status === "checking") return { status: "active", startedAt: s.startedAt, lastConfirmedAt: e.t };
      if (s.status === "active") return { ...s, lastConfirmedAt: e.t };
      if (s.checkSentAt === null || e.t >= s.checkSentAt + FOCUS_CHECK_TIMEOUT_MS) return s;
      return { ...s, lastConfirmedAt: e.t, checkSentAt: null };
    case "stop":
      return {
        status: "ended",
        startedAt: s.startedAt,
        endedAt: s.status === "disconnected" ? s.disconnectedAt : e.t,
        endReason: "stopped",
      };
    case "replaced":
      return {
        status: "ended",
        startedAt: s.startedAt,
        endedAt: s.status === "disconnected" ? s.disconnectedAt : e.t,
        endReason: "replaced",
      };
    case "disconnect":
      if (s.status === "disconnected") return s;
      return {
        status: "disconnected",
        startedAt: s.startedAt,
        lastConfirmedAt: s.lastConfirmedAt,
        disconnectedAt: e.t,
        checkSentAt: s.status === "checking" ? s.checkSentAt : null,
      };
    case "reconnect":
      if (s.status !== "disconnected") return s;
      return s.checkSentAt !== null
        ? {
            status: "checking",
            startedAt: s.startedAt,
            lastConfirmedAt: s.lastConfirmedAt,
            checkSentAt: s.checkSentAt,
          }
        : { status: "active", startedAt: s.startedAt, lastConfirmedAt: s.lastConfirmedAt };
  }
}

export function treeOutcome(endReason: FocusEndReason, creditedMinutes: number): "grown" | "wilted" | null {
  if (endReason === "check_missed") return "wilted";
  if (creditedMinutes >= TREE_MIN_MINUTES) return "grown";
  if (endReason === "stopped") return "wilted";
  return null;
}

export const ZONE_RHYTHM_MAX_MS = 8 * HOUR_MS;

export function zoneRhythmShouldStop(input: {
  startedAt: number;
  now: number;
  participantsInZone: number;
}): boolean {
  return input.participantsInZone === 0 || input.now - input.startedAt >= ZONE_RHYTHM_MAX_MS;
}
