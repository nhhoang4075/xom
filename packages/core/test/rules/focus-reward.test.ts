import { expect, test } from "bun:test";
import { focusReward } from "#src/rules/economy.ts";

test("carries fractional minutes across Focus sessions", () => {
  expect(focusReward({ minutesBeforeToday: 0, minutes: 2.5 })).toBe(0);
  expect(focusReward({ minutesBeforeToday: 2.5, minutes: 2.5 })).toBe(1);
  expect(focusReward({ minutesBeforeToday: 189.5, minutes: 0.5 })).toBe(1);
});

test("caps Focus rewards at 48 Xu, or 24 Xu for new accounts", () => {
  expect(focusReward({ minutesBeforeToday: 180, minutes: 180 })).toBe(12);
  expect(focusReward({ minutesBeforeToday: 300, minutes: 60 })).toBe(0);
  expect(focusReward({ minutesBeforeToday: 0, minutes: 360 })).toBe(48);
  expect(focusReward({ minutesBeforeToday: 110, minutes: 30, newAccount: true })).toBe(2);
  expect(focusReward({ minutesBeforeToday: 120, minutes: 60, newAccount: true })).toBe(0);
  expect(focusReward({ minutesBeforeToday: 0, minutes: 360, newAccount: true })).toBe(24);
});
