import { describe, expect, test } from "bun:test";
import {
  applyStreakDay,
  dayQualifies,
  displayedStreak,
  EMPTY_STREAK,
  pairStreakReward,
  streakReward,
} from "#src/rules/streak.ts";
import { vnDayIndex } from "#src/rules/time.ts";

const tue = vnDayIndex(Date.parse("2026-10-13T05:00:00Z")); // thứ Ba

describe("chuỗi", () => {
  test("điều kiện ngày", () => {
    expect(dayQualifies({ focusMinutes: 25, gatherings: 0 })).toBe(true);
    expect(dayQualifies({ focusMinutes: 24, gatherings: 0 })).toBe(false);
    expect(dayQualifies({ focusMinutes: 0, gatherings: 1 })).toBe(true);
  });
  test("ngày liên tiếp tăng; cùng ngày không đổi", () => {
    let r = applyStreakDay(EMPTY_STREAK, tue);
    expect(r.state.current).toBe(1);
    expect(r.reset).toBe(false);
    r = applyStreakDay(r.state, tue);
    expect(r.advanced).toBe(false);
    r = applyStreakDay(r.state, tue + 1);
    expect(r.state.current).toBe(2);
  });
  test("lỡ 1 ngày: dùng phiếu nghỉ; lỡ thêm lần nữa cùng tuần: đứt", () => {
    let s = applyStreakDay(EMPTY_STREAK, tue).state; // T3
    let r = applyStreakDay(s, tue + 2); // T5, lỡ T4
    expect(r.usedFreeze).toBe(true);
    expect(r.state.current).toBe(2);
    expect(r.state.freezesLeft).toBe(0);
    s = r.state;
    r = applyStreakDay(s, tue + 4); // T7, lỡ T6, hết phiếu
    expect(r.reset).toBe(true);
    expect(r.state.current).toBe(1);
    expect(r.state.best).toBe(2);
  });
  test("phiếu nạp lại tuần mới", () => {
    let s = applyStreakDay(EMPTY_STREAK, tue).state;
    s = applyStreakDay(s, tue + 2).state; // dùng phiếu tuần này
    s = applyStreakDay(s, tue + 3).state;
    s = applyStreakDay(s, tue + 4).state;
    s = applyStreakDay(s, tue + 5).state; // CN
    const r = applyStreakDay(s, tue + 7); // T3 tuần sau, lỡ T2 tuần sau
    expect(r.usedFreeze).toBe(true);
    expect(r.state.current).toBe(6);
  });
  test("lỡ 2 ngày: đứt dù còn phiếu", () => {
    const s = applyStreakDay(EMPTY_STREAK, tue).state;
    expect(applyStreakDay(s, tue + 3).state.current).toBe(1);
  });
  test("hiển thị", () => {
    const s = applyStreakDay(applyStreakDay(EMPTY_STREAK, tue).state, tue + 1).state;
    expect(displayedStreak(s, tue + 2)).toBe(2);
    expect(displayedStreak(s, tue + 3)).toBe(2); // còn phiếu
    expect(displayedStreak(s, tue + 4)).toBe(0);
    expect(displayedStreak(EMPTY_STREAK, tue)).toBe(0);
  });
  test("thưởng", () => {
    expect([1, 2, 7, 8, 14, 15, 22, 100].map(streakReward)).toEqual([0, 5, 5, 10, 10, 15, 20, 20]);
    expect(pairStreakReward(7)).toBe(20);
    expect(pairStreakReward(8)).toBe(0);
  });
});
