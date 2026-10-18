/**
 * Chuỗi (solo, đôi) và phiếu nghỉ. Ngày theo giờ VN (`vnDayIndex`). Nguồn: spec/02-domain.md §4.6.
 */
import { vnWeekIndexOfDay } from "./time.ts";

/** Một ngày "giữ chuỗi" khi có ≥ 25 phút tập trung được tính (đơn vị: phút), hoặc có mặt trong ≥ 1 tụ họp (đã chốt). */
export const STREAK_MIN_FOCUS_MINUTES = 25;
/** Số phiếu nghỉ nạp mỗi tuần: 1 phiếu, không cộng dồn (đã chốt 1/tuần; không cộng dồn là đề xuất). */
export const STREAK_FREEZES_PER_WEEK = 1;
/** Mỗi user có tối đa 5 chuỗi đôi (đề xuất, giống Duolingo). */
export const MAX_PAIR_STREAKS = 5;

/** Một ngày có đủ điều kiện giữ chuỗi không: `focusMinutes` ≥ {@link STREAK_MIN_FOCUS_MINUTES} hoặc `gatherings` ≥ 1. */
export function dayQualifies(input: { focusMinutes: number; gatherings: number }): boolean {
  return input.focusMinutes >= STREAK_MIN_FOCUS_MINUTES || input.gatherings >= 1;
}

/** Trạng thái chuỗi của một user (solo) hoặc một cặp (đôi). Hàm thuần: nhận trạng thái cũ, trả trạng thái mới. */
export interface StreakState {
  /** Số ngày liên tiếp hiện tại. */
  current: number;
  /** Kỷ lục số ngày liên tiếp. */
  best: number;
  /** `vnDayIndex` của ngày đạt gần nhất; `null` nếu chưa từng đạt. */
  lastDay: number | null;
  /** Số phiếu nghỉ còn lại trong tuần. */
  freezesLeft: number;
  /** Tuần (`vnWeekIndex`) của lần nạp phiếu gần nhất; `null` nếu chưa nạp. */
  freezeWeek: number | null;
}

/** Trạng thái chuỗi ban đầu của user/cặp chưa có hoạt động nào. */
export const EMPTY_STREAK: StreakState = {
  current: 0,
  best: 0,
  lastDay: null,
  freezesLeft: 0,
  freezeWeek: null,
};

/** Nạp phiếu nghỉ (về {@link STREAK_FREEZES_PER_WEEK}) nếu `day` đã sang tuần mới so với lần nạp trước (tuần bắt đầu thứ Hai giờ VN). Cùng tuần thì trả nguyên trạng thái. */
export function refillFreezes(s: StreakState, day: number): StreakState {
  const week = vnWeekIndexOfDay(day);
  if (s.freezeWeek === week) return s;
  return { ...s, freezesLeft: STREAK_FREEZES_PER_WEEK, freezeWeek: week };
}

/** Kết quả của {@link applyStreakDay}: trạng thái mới và những gì vừa xảy ra. */
export interface StreakUpdate {
  /** Trạng thái chuỗi sau khi cập nhật. */
  state: StreakState;
  /** Ngày này làm chuỗi tăng (lần đầu đạt trong ngày). */
  advanced: boolean;
  /** Có dùng một phiếu nghỉ để cứu ngày bị lỡ. */
  usedFreeze: boolean;
  /** Chuỗi bị đứt và bắt đầu lại từ 1. */
  reset: boolean;
}

/**
 * Ghi nhận ngày `day` (`vnDayIndex`) đã đạt điều kiện. Gọi nhiều lần trong cùng ngày không đổi gì.
 * Lỡ đúng 1 ngày và còn phiếu thì dùng phiếu, chuỗi vẫn tăng. Lỡ từ 2 ngày thì về 1, giữ `best`.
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

/** Chuỗi hiển thị hôm nay (`today` = `vnDayIndex`): còn sống nếu đạt hôm qua/hôm nay, hoặc lỡ đúng 1 ngày mà còn phiếu; ngược lại là 0. */
export function displayedStreak(s: StreakState, today: number): number {
  if (s.lastDay === null) return 0;
  const gap = today - s.lastDay;
  if (gap <= 1) return s.current;
  if (gap === 2 && refillFreezes(s, today - 1).freezesLeft > 0) return s.current;
  return 0;
}

/** Xu thưởng giữ chuỗi solo mỗi ngày theo chuỗi `current` (đã chốt +5 đến +20): ngày 2-7: 5, 8-14: 10, 15-21: 15, từ 22: 20. Ngày 1: 0. */
export function streakReward(current: number): number {
  if (current < 2) return 0;
  return Math.min(20, 5 * (1 + Math.floor((current - 1) / 7)));
}

/** Chuỗi đôi: Xu thưởng mỗi người khi chạm mốc, khoá = số ngày, giá trị = Xu (đề xuất): 7 ngày: 20, 30 ngày: 50, 100 ngày: 100. */
export const PAIR_STREAK_MILESTONES: Record<number, number> = { 7: 20, 30: 50, 100: 100 };

/** Xu thưởng mỗi người cho chuỗi đôi `current` ngày; 0 nếu không phải mốc trong {@link PAIR_STREAK_MILESTONES}. */
export function pairStreakReward(current: number): number {
  return PAIR_STREAK_MILESTONES[current] ?? 0;
}
