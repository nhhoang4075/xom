import { describe, expect, test } from "bun:test";
import {
  applyStreakDay,
  dayQualifies,
  displayedStreak,
  EMPTY_STREAK,
  streakReward,
} from "#src/rules/streak.ts";
import { dayIndex, weekIndexOfDay } from "#src/rules/time.ts";

const tue = dayIndex(Date.parse("2026-10-13T05:00:00Z"), "Asia/Ho_Chi_Minh");

describe("streak", () => {
  test("day qualification", () => {
    expect(dayQualifies({ focusMinutes: 25, gatherings: 0 })).toBe(true);
    expect(dayQualifies({ focusMinutes: 24, gatherings: 0 })).toBe(false);
    expect(dayQualifies({ focusMinutes: 0, gatherings: 1 })).toBe(true);
  });
  test("consecutive days increase the streak; the same day changes nothing", () => {
    let r = applyStreakDay(EMPTY_STREAK, tue);
    expect(r.state.current).toBe(1);
    expect(r.reset).toBe(false);
    r = applyStreakDay(r.state, tue);
    expect(r.advanced).toBe(false);
    r = applyStreakDay(r.state, tue + 1);
    expect(r.state.current).toBe(2);
  });
  test("missing one day: use a freeze; missing again in the same week: broken", () => {
    let s = applyStreakDay(EMPTY_STREAK, tue).state;
    let r = applyStreakDay(s, tue + 2);
    expect(r.usedFreeze).toBe(true);
    expect(r.state.current).toBe(2);
    expect(r.state.freezesLeft).toBe(0);
    s = r.state;
    r = applyStreakDay(s, tue + 4);
    expect(r.reset).toBe(true);
    expect(r.state.current).toBe(1);
    expect(r.state.best).toBe(2);
  });
  test("freezes refill in a new week", () => {
    let s = applyStreakDay(EMPTY_STREAK, tue).state;
    s = applyStreakDay(s, tue + 2).state;
    s = applyStreakDay(s, tue + 3).state;
    s = applyStreakDay(s, tue + 4).state;
    s = applyStreakDay(s, tue + 5).state;
    const r = applyStreakDay(s, tue + 7);
    expect(r.usedFreeze).toBe(true);
    expect(r.state.current).toBe(6);
  });
  test("missing 2 days: broken even with freezes left", () => {
    const s = applyStreakDay(EMPTY_STREAK, tue).state;
    expect(applyStreakDay(s, tue + 3).state.current).toBe(1);
  });
  test("display", () => {
    const s = applyStreakDay(applyStreakDay(EMPTY_STREAK, tue).state, tue + 1).state;
    expect(displayedStreak(s, tue + 2)).toBe(2);
    expect(displayedStreak(s, tue + 3)).toBe(2);
    expect(displayedStreak(s, tue + 4)).toBe(0);
    expect(displayedStreak(EMPTY_STREAK, tue)).toBe(0);
  });
  test("one missed day is alive only when the current week's ticket is left", () => {
    const lastDay = tue;
    const freezeWeek = weekIndexOfDay(lastDay);
    expect(displayedStreak({ current: 4, best: 4, lastDay, freezesLeft: 1, freezeWeek }, lastDay + 2)).toBe(
      4,
    );
    expect(displayedStreak({ current: 4, best: 4, lastDay, freezesLeft: 0, freezeWeek }, lastDay + 2)).toBe(
      0,
    );
  });
  test("reward", () => {
    expect([1, 2, 7, 8, 14, 15, 22, 100].map(streakReward)).toEqual([0, 5, 5, 10, 10, 15, 20, 20]);
  });
  test("day by time zone: a New_York streak across the 08/03/2026 clock change (23 hours) stays consecutive", () => {
    const ny = "America/New_York";
    const d = (iso: string) => dayIndex(Date.parse(iso), ny);
    let s = applyStreakDay(EMPTY_STREAK, d("2026-03-08T04:30:00Z")).state;
    s = applyStreakDay(s, d("2026-03-09T03:30:00Z")).state;
    s = applyStreakDay(s, d("2026-03-10T03:30:00Z")).state;
    expect(s.current).toBe(3);
    expect(s.freezesLeft).toBe(1);
  });
  test("freezes refill at Monday 00:00 in the user's time zone", () => {
    const vn = "Asia/Ho_Chi_Minh";
    const ny = "America/New_York";
    const t = Date.parse("2026-10-18T20:00:00Z");
    expect(weekIndexOfDay(dayIndex(t, vn))).toBe(weekIndexOfDay(dayIndex(t, ny)) + 1);
    const sunNy = applyStreakDay(EMPTY_STREAK, dayIndex(t, ny)).state;
    const monVn = applyStreakDay(EMPTY_STREAK, dayIndex(t, vn)).state;
    expect(monVn.freezeWeek).toBe(sunNy.freezeWeek! + 1);
  });
});
