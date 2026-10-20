import { describe, expect, test } from "bun:test";
import {
  applyDailyCap,
  DAILY_COIN_CAP,
  FOCUS_RATE_NEW_ACCOUNT,
  focusCoinsForDayMinutes,
  focusDailyCap,
  focusReward,
  fundShare,
  isNewAccount,
  rewardIdempotencyKey,
  splitReward,
  withinCountLimit,
} from "#src/rules/economy.ts";

describe("focusReward", () => {
  test("1 Xu / 5 phút trong 3 giờ đầu", () => {
    expect(focusReward({ minutesBeforeToday: 0, minutes: 25 })).toBe(5);
    expect(focusReward({ minutesBeforeToday: 0, minutes: 4 })).toBe(0);
    expect(focusCoinsForDayMinutes(180)).toBe(36);
  });
  test("phút lẻ cộng dồn qua nhiều phiên, không mất do làm tròn", () => {
    const a = focusReward({ minutesBeforeToday: 0, minutes: 4 });
    const b = focusReward({ minutesBeforeToday: 4, minutes: 4 });
    expect(a + b).toBe(1);
  });
  test("giảm dần sau 3 giờ: 1 Xu / 10 phút tới 5 giờ, sau đó 0", () => {
    expect(focusReward({ minutesBeforeToday: 180, minutes: 60 })).toBe(6);
    expect(focusReward({ minutesBeforeToday: 170, minutes: 20 })).toBe(2 + 1);
    expect(focusReward({ minutesBeforeToday: 300, minutes: 120 })).toBe(0);
    expect(focusDailyCap()).toBe(48);
    expect(focusCoinsForDayMinutes(10_000)).toBe(48);
  });
  test("tài khoản mới: trần 24 Xu (2 giờ)", () => {
    expect(focusDailyCap(FOCUS_RATE_NEW_ACCOUNT)).toBe(24);
    expect(focusReward({ minutesBeforeToday: 100, minutes: 100, newAccount: true })).toBe(4);
  });
  test("đầu vào âm hoặc lẻ", () => {
    expect(focusReward({ minutesBeforeToday: -5, minutes: -1 })).toBe(0);
    expect(focusReward({ minutesBeforeToday: 0, minutes: 9.9 })).toBe(1);
  });
});

describe("fundShare / splitReward", () => {
  test("20% làm tròn nửa lên", () => {
    expect([0, 1, 2, 3, 5, 15, 30, 48].map(fundShare)).toEqual([0, 0, 0, 1, 1, 3, 6, 10]);
    expect(fundShare(-3)).toBe(0);
  });
  test("XP = Xu gộp; user + quỹ = gộp", () => {
    expect(splitReward(15, true)).toEqual({ userCoins: 12, fundCoins: 3, xp: 15 });
    expect(splitReward(15, false)).toEqual({ userCoins: 15, fundCoins: 0, xp: 15 });
  });
});

describe("trần", () => {
  test("trần ngày chung cắt phần vượt", () => {
    expect(applyDailyCap({ amount: 15, reason: "gathering", earnedToday: DAILY_COIN_CAP - 10 })).toBe(10);
    expect(applyDailyCap({ amount: 15, reason: "gathering", earnedToday: DAILY_COIN_CAP })).toBe(0);
    expect(applyDailyCap({ amount: 15, reason: "gathering", earnedToday: 50, newAccount: true })).toBe(10);
  });
  test("quest và streak không tính trần ngày", () => {
    expect(applyDailyCap({ amount: 300, reason: "quest", earnedToday: 1000 })).toBe(300);
    expect(applyDailyCap({ amount: 20, reason: "streak", earnedToday: 1000 })).toBe(20);
  });
  test("giới hạn số lần", () => {
    expect(withinCountLimit("gathering", 2)).toBe(true);
    expect(withinCountLimit("gathering", 3)).toBe(false);
    expect(withinCountLimit("thanks", 9)).toBe(true);
    expect(withinCountLimit("thanks", 5, true)).toBe(false);
    expect(withinCountLimit("focus", 999)).toBe(true);
  });
  test("tài khoản mới < 3 ngày", () => {
    const day = 86_400_000;
    expect(isNewAccount(0, 3 * day - 1)).toBe(true);
    expect(isNewAccount(0, 3 * day)).toBe(false);
  });
  test("idempotency key ổn định", () => {
    expect(rewardIdempotencyKey("gathering", "g1", "u1")).toBe("gathering:g1:u1");
  });
});
