/**
 * Chuỗi (solo, đôi) và phiếu nghỉ. Ngày theo giờ VN (`vnDayIndex`). Nguồn: spec/02-domain.md §4.6.
 */
import { vnWeekIndexOfDay } from "./time.ts";

/** Một ngày "giữ chuỗi" khi có ≥ 25 phút tập trung được tính, hoặc có mặt trong ≥ 1 tụ họp (đã chốt). */
export const STREAK_MIN_FOCUS_MINUTES = 25;
/** Phiếu nghỉ: 1 phiếu mỗi tuần, không cộng dồn (đã chốt 1/tuần; không cộng dồn là đề xuất). */
export const STREAK_FREEZES_PER_WEEK = 1;
/** Mỗi user có tối đa 5 chuỗi đôi (đề xuất, giống Duolingo). */
export const MAX_PAIR_STREAKS = 5;

export function dayQualifies(input: { focusMinutes: number; gatherings: number }): boolean {
  return input.focusMinutes >= STREAK_MIN_FOCUS_MINUTES || input.gatherings >= 1;
}

export interface StreakState {
  current: number;
  best: number;
  /** vnDayIndex của ngày đạt gần nhất; null nếu chưa từng. */
  lastDay: number | null;
  freezesLeft: number;
  /** Tuần (vnWeekIndex) lần nạp phiếu gần nhất. */
  freezeWeek: number | null;
}

export const EMPTY_STREAK: StreakState = {
  current: 0,
  best: 0,
  lastDay: null,
  freezesLeft: 0,
  freezeWeek: null,
};

/** Nạp phiếu nghỉ đầu mỗi tuần (thứ Hai giờ VN). */
export function refillFreezes(s: StreakState, day: number): StreakState {
  const week = vnWeekIndexOfDay(day);
  if (s.freezeWeek === week) return s;
  return { ...s, freezesLeft: STREAK_FREEZES_PER_WEEK, freezeWeek: week };
}

export interface StreakUpdate {
  state: StreakState;
  /** Ngày này làm chuỗi tăng (lần đầu đạt trong ngày). */
  advanced: boolean;
  usedFreeze: boolean;
  /** Chuỗi bị đứt và bắt đầu lại từ 1. */
  reset: boolean;
}

/**
 * Ghi nhận ngày `day` đã đạt điều kiện. Gọi nhiều lần trong cùng ngày không đổi gì.
 * Lỡ đúng 1 ngày và còn phiếu → dùng phiếu, chuỗi vẫn tăng. Lỡ ≥ 2 ngày → về 1, giữ `best`.
 */
export function applyStreakDay(prev: StreakState, day: number): StreakUpdate {
  // Phiếu dùng cho ngày bị lỡ (day − 1) nên nạp theo tuần của ngày đó.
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

/** Chuỗi hiển thị hôm nay: còn sống nếu đạt hôm qua/hôm nay, hoặc lỡ đúng 1 ngày mà còn phiếu. */
export function displayedStreak(s: StreakState, today: number): number {
  if (s.lastDay === null) return 0;
  const gap = today - s.lastDay;
  if (gap <= 1) return s.current;
  if (gap === 2 && refillFreezes(s, today - 1).freezesLeft > 0) return s.current;
  return 0;
}

/** Thưởng giữ chuỗi solo mỗi ngày (đã chốt +5 → +20): ngày 2–7: 5, 8–14: 10, 15–21: 15, ≥ 22: 20. Ngày 1: 0. */
export function streakReward(current: number): number {
  if (current < 2) return 0;
  return Math.min(20, 5 * (1 + Math.floor((current - 1) / 7)));
}

/** Chuỗi đôi: thưởng mỗi người khi chạm mốc (đề xuất). */
export const PAIR_STREAK_MILESTONES: Record<number, number> = { 7: 20, 30: 50, 100: 100 };

export function pairStreakReward(current: number): number {
  return PAIR_STREAK_MILESTONES[current] ?? 0;
}
