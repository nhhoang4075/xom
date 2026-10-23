import { describe, expect, test } from "bun:test";
import {
  applyStreakDay,
  dayQualifies,
  displayedStreak,
  EMPTY_STREAK,
  streakReward,
} from "#src/rules/streak.ts";
import { dayIndex, weekIndexOfDay } from "#src/rules/time.ts";

const tue = dayIndex(Date.parse("2026-10-13T05:00:00Z"), "Asia/Ho_Chi_Minh"); // thứ Ba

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
  });
  test("ngày theo múi giờ: chuỗi New_York qua ngày chuyển giờ 08/03/2026 (23 giờ) vẫn liên tiếp", () => {
    const ny = "America/New_York";
    const d = (iso: string) => dayIndex(Date.parse(iso), ny);
    let s = applyStreakDay(EMPTY_STREAK, d("2026-03-08T04:30:00Z")).state; // 23:30 EST 07/03
    s = applyStreakDay(s, d("2026-03-09T03:30:00Z")).state; // 23:30 EDT 08/03
    s = applyStreakDay(s, d("2026-03-10T03:30:00Z")).state; // 23:30 EDT 09/03
    expect(s.current).toBe(3);
    expect(s.freezesLeft).toBe(1);
  });
  test("phiếu nghỉ nạp lúc thứ Hai 00:00 theo múi giờ của user", () => {
    const vn = "Asia/Ho_Chi_Minh";
    const ny = "America/New_York";
    const t = Date.parse("2026-10-18T20:00:00Z"); // 03:00 thứ Hai 19/10 ở VN, 16:00 Chủ nhật 18/10 ở New_York
    expect(weekIndexOfDay(dayIndex(t, vn))).toBe(weekIndexOfDay(dayIndex(t, ny)) + 1);
    const sunNy = applyStreakDay(EMPTY_STREAK, dayIndex(t, ny)).state;
    const monVn = applyStreakDay(EMPTY_STREAK, dayIndex(t, vn)).state;
    expect(monVn.freezeWeek).toBe(sunNy.freezeWeek! + 1);
  });
});
