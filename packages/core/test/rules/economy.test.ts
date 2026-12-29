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
  test("1 Xu per 5 minutes in the first 3 hours", () => {
    expect(focusReward({ minutesBeforeToday: 0, minutes: 25 })).toBe(5);
    expect(focusReward({ minutesBeforeToday: 0, minutes: 4 })).toBe(0);
    expect(focusCoinsForDayMinutes(180)).toBe(36);
  });
  test("leftover minutes accumulate across sessions without rounding loss", () => {
    const a = focusReward({ minutesBeforeToday: 0, minutes: 4 });
    const b = focusReward({ minutesBeforeToday: 4, minutes: 4 });
    expect(a + b).toBe(1);
  });
  test("tapers after 3 hours: 1 Xu per 10 minutes until 5 hours, then 0", () => {
    expect(focusReward({ minutesBeforeToday: 180, minutes: 60 })).toBe(6);
    expect(focusReward({ minutesBeforeToday: 170, minutes: 20 })).toBe(2 + 1);
    expect(focusReward({ minutesBeforeToday: 300, minutes: 120 })).toBe(0);
    expect(focusDailyCap()).toBe(48);
    expect(focusCoinsForDayMinutes(10_000)).toBe(48);
  });
  test("new account: cap 24 Xu (2 hours)", () => {
    expect(focusDailyCap(FOCUS_RATE_NEW_ACCOUNT)).toBe(24);
    expect(focusReward({ minutesBeforeToday: 100, minutes: 100, newAccount: true })).toBe(4);
  });
  test("negative or fractional input", () => {
    expect(focusReward({ minutesBeforeToday: -5, minutes: -1 })).toBe(0);
    expect(focusReward({ minutesBeforeToday: 0, minutes: 9.9 })).toBe(1);
  });
});

describe("fundShare / splitReward", () => {
  test("20% rounds half up", () => {
    expect([0, 1, 2, 3, 5, 15, 30, 48].map(fundShare)).toEqual([0, 0, 0, 1, 1, 3, 6, 10]);
    expect(fundShare(-3)).toBe(0);
  });
  test("XP = total Xu; user + fund = total", () => {
    expect(splitReward(15, true)).toEqual({ userCoins: 12, fundCoins: 3, xp: 15 });
    expect(splitReward(3, true, "thanks")).toEqual({ userCoins: 3, fundCoins: 0, xp: 3 });
    expect(splitReward(15, true, "gathering")).toEqual({ userCoins: 12, fundCoins: 3, xp: 15 });
    expect(splitReward(15, false)).toEqual({ userCoins: 15, fundCoins: 0, xp: 15 });
  });
});

describe("caps", () => {
  test("the shared daily cap cuts the excess", () => {
    expect(applyDailyCap({ amount: 15, reason: "gathering", earnedToday: DAILY_COIN_CAP - 10 })).toBe(10);
    expect(applyDailyCap({ amount: 15, reason: "gathering", earnedToday: DAILY_COIN_CAP })).toBe(0);
    expect(applyDailyCap({ amount: 15, reason: "gathering", earnedToday: 50, newAccount: true })).toBe(10);
  });
  test("quest and streak do not count toward the daily cap", () => {
    expect(applyDailyCap({ amount: 300, reason: "quest", earnedToday: 1000 })).toBe(300);
    expect(applyDailyCap({ amount: 20, reason: "streak", earnedToday: 1000 })).toBe(20);
  });
  test("count limit", () => {
    expect(withinCountLimit("gathering", 2)).toBe(true);
    expect(withinCountLimit("gathering", 3)).toBe(false);
    expect(withinCountLimit("thanks", 9)).toBe(true);
    expect(withinCountLimit("thanks", 5, true)).toBe(false);
    expect(withinCountLimit("focus", 999)).toBe(true);
  });
  test("new account under 3 days", () => {
    const day = 86_400_000;
    expect(isNewAccount(0, 3 * day - 1)).toBe(true);
    expect(isNewAccount(0, 3 * day)).toBe(false);
  });
  test("stable idempotency key", () => {
    expect(rewardIdempotencyKey("gathering", "g1", "u1")).toBe("gathering:g1:u1");
  });
});
