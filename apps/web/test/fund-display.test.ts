import { expect, test } from "bun:test";
import {
  contributionGauge,
  contributionPresets,
  fundLevelProgress,
  ledgerDeltaText,
  ledgerReasonLabel,
  parseContribution,
  userLevelProgress,
} from "#src/lib/economy/fund-display.ts";

test("the fund progress runs from the current level threshold to the next one", () => {
  expect(fundLevelProgress({ spaceLevel: 1, totalContributed: 0, nextLevelAt: 1500 })).toEqual({
    fill: 0,
    remaining: 1500,
  });
  expect(fundLevelProgress({ spaceLevel: 2, totalContributed: 3250, nextLevelAt: 5000 })).toEqual({
    fill: 0.5,
    remaining: 1750,
  });
  expect(fundLevelProgress({ spaceLevel: 4, totalContributed: 20000, nextLevelAt: null })).toEqual({
    fill: 1,
    remaining: null,
  });
});

test("the user level progress runs from the level floor to the next level XP", () => {
  expect(userLevelProgress({ userLevel: 1, xp: 0, nextLevelXp: 100 })).toEqual({ fill: 0, remaining: 100 });
  expect(userLevelProgress({ userLevel: 1, xp: 25, nextLevelXp: 100 })).toEqual({
    fill: 0.25,
    remaining: 75,
  });
});

test("a contribution is a whole number of at least 1 Xu and not more than the wallet", () => {
  expect(parseContribution("50", 120)).toEqual({ ok: true, amount: 50 });
  expect(parseContribution(" 1 ", 1)).toEqual({ ok: true, amount: 1 });
  expect(parseContribution("0", 120).ok).toBe(false);
  expect(parseContribution("", 120).ok).toBe(false);
  expect(parseContribution("1.5", 120).ok).toBe(false);
  expect(parseContribution("-3", 120).ok).toBe(false);
  expect(parseContribution("121", 120)).toEqual({ ok: false, message: "Số Xu vượt quá số dư ví." });
  expect(parseContribution("500", null)).toEqual({ ok: true, amount: 500 });
});

test("ledger lines use the glossary names and a signed Xu amount", () => {
  expect(ledgerReasonLabel("fund_contribution")).toBe("Góp vào quỹ xóm");
  expect(ledgerDeltaText(50)).toBe("+50 Xu");
  expect(ledgerDeltaText(-1200)).toBe("−1.200 Xu");
});

test("the coin gauge fills in proportion to the amount and never shows less than one coin", () => {
  expect(contributionGauge(1, 450)).toBe(1);
  expect(contributionGauge(225, 450)).toBe(5);
  expect(contributionGauge(450, 450)).toBe(10);
  expect(contributionGauge(5, 0)).toBe(0);
});

test("the quick amounts stay below the wallet and end with all of it", () => {
  expect(contributionPresets(450)).toEqual([10, 50, 100, 450]);
  expect(contributionPresets(30)).toEqual([10, 30]);
  expect(contributionPresets(10)).toEqual([10]);
  expect(contributionPresets(0)).toEqual([]);
});
