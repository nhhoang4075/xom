import { weekIndexOfDay } from "./time.ts";

export const STREAK_MIN_FOCUS_MINUTES = 25;
export const STREAK_FREEZES_PER_WEEK = 1;

export function dayQualifies(input: { focusMinutes: number; gatherings: number }): boolean {
  return input.focusMinutes >= STREAK_MIN_FOCUS_MINUTES || input.gatherings >= 1;
}

export interface StreakState {
  current: number;
  best: number;
  lastDay: number | null;
  freezesLeft: number;
  freezeWeek: number | null;
}

export const EMPTY_STREAK: StreakState = {
  current: 0,
  best: 0,
  lastDay: null,
  freezesLeft: 0,
  freezeWeek: null,
};

export function refillFreezes(s: StreakState, day: number): StreakState {
  const week = weekIndexOfDay(day);
  if (s.freezeWeek === week) return s;
  return { ...s, freezesLeft: STREAK_FREEZES_PER_WEEK, freezeWeek: week };
}

export interface StreakUpdate {
  state: StreakState;
  advanced: boolean;
  usedFreeze: boolean;
  reset: boolean;
}

export function applyStreakDay(prev: StreakState, day: number): StreakUpdate {
  let s = refillFreezes(prev, day - 1);
  if (s.lastDay !== null && day <= s.lastDay)
    return { state: s, advanced: false, usedFreeze: false, reset: false };
  let usedFreeze = false;
  let reset = false;
  let current: number;
  const gap = s.lastDay === null ? null : day - s.lastDay;
  if (gap === 1) current = s.current + 1;
  else if (gap === 2 && s.freezesLeft > 0) {
    current = s.current + 1;
    usedFreeze = true;
    s = { ...s, freezesLeft: s.freezesLeft - 1 };
  } else {
    current = 1;
    reset = gap !== null;
  }
  s = refillFreezes(s, day);
  const state = { ...s, current, best: Math.max(s.best, current), lastDay: day };
  return { state, advanced: true, usedFreeze, reset };
}

export function displayedStreak(s: StreakState, today: number): number {
  if (s.lastDay === null) return 0;
  const gap = today - s.lastDay;
  if (gap <= 1) return s.current;
  if (gap === 2 && refillFreezes(s, today - 1).freezesLeft > 0) return s.current;
  return 0;
}

export function streakReward(current: number): number {
  if (current < 2) return 0;
  return Math.min(20, 5 * (1 + Math.floor((current - 1) / 7)));
}
