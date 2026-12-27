import { expect, test } from "bun:test";
import type { LedgerEntry } from "@xom/protocol";
import {
  contributionPresets,
  contributionRefused,
  contributionSubmission,
  digitAt,
  digitCount,
  digitWheelFits,
  fundLevelProgress,
  ledgerDeltaText,
  ledgerReasonLabel,
  parseContribution,
  stepDigit,
  userLevelProgress,
  xpByLedgerLine,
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
  expect(ledgerReasonLabel("fund_contribution")).toBe("Đóng góp tự nguyện");
  expect(ledgerDeltaText(50)).toBe("+50 Xu");
  expect(ledgerDeltaText(-1200)).toBe("−1.200 Xu");
});

test("the odometer wheels read, wrap and clamp a digit", () => {
  expect(digitCount(450)).toBe(3);
  expect(digitCount(0)).toBe(1);
  expect(digitAt(450, 1)).toBe(5);
  expect(stepDigit(10, 1, 1, 450)).toBe(20);
  expect(stepDigit(10, 0, 1, 450)).toBe(11);
  expect(stepDigit(19, 0, 1, 450)).toBe(10);
  expect(stepDigit(440, 2, 1, 450)).toBe(450);
  expect(stepDigit(5, 0, -5, 450)).toBe(1);
});

test("the digit wheel uses its full size only when it fits the measured content width", () => {
  expect(digitWheelFits(238, 238)).toBe(true);
  expect(digitWheelFits(237, 238)).toBe(false);
  expect(digitWheelFits(238, 184)).toBe(true);
  expect(digitWheelFits(238, 248)).toBe(false);
  expect(digitWheelFits(0, 56)).toBe(false);
});

test("the quick amounts stay below the wallet and end with all of it", () => {
  expect(contributionPresets(450)).toEqual([10, 50, 100, 450]);
  expect(contributionPresets(30)).toEqual([10, 30]);
  expect(contributionPresets(10)).toEqual([10]);
  expect(contributionPresets(0)).toEqual([]);
});

test("invalid pasted amounts are rejected rather than normalized to different gifts", () => {
  for (const pasted of ["-10", "1,5", "1.5", "5x", "999999999999999999999"]) {
    expect(contributionSubmission(null, pasted, 100, () => "unexpected").ok).toBe(false);
  }
});

test("uncertain contribution retries keep the original amount and key despite balance changes", () => {
  const first = contributionSubmission(null, "10", 15, () => "original-key");
  if (!first.ok) throw new Error("unexpected rejection");
  expect(first.attempt).toEqual({ amount: 10, key: "original-key" });
  for (const balance of [5, 0, null]) {
    expect(contributionSubmission(first.attempt, String(balance), balance, () => "new-key")).toEqual(first);
  }
  expect(contributionSubmission(null, "5", 5, () => "new-key")).toEqual({
    ok: true,
    attempt: { amount: 5, key: "new-key" },
  });
});

test("only a definitive refusal releases a pending contribution", () => {
  for (const status of [400, 401, 403, 404, 422]) expect(contributionRefused(status)).toBe(true);
  for (const status of [408, 409, 429, 500, 503]) expect(contributionRefused(status)).toBe(false);
});

test("experience is matched to the reward line it came with", () => {
  const line = (ledgerEntryId: string, delta: number, refId: string | null, createdAt: string) =>
    ({
      ledgerEntryId,
      delta,
      reason: "focus",
      ref: refId === null ? null : { kind: "focus_session", id: refId },
      createdAt,
    }) as LedgerEntry;
  const lines = [
    line("day-two", 2, "a", "2026-01-02T00:00:00.000Z"),
    line("day-one", 4, "a", "2026-01-01T00:00:00.000Z"),
    line("no-ref", 1, null, "2026-01-01T00:00:00.000Z"),
  ];
  const xp = [line("x1", 5, "a", "2026-01-01T00:00:00.000Z"), line("x2", 3, "a", "2026-01-02T00:00:00.000Z")];
  expect([...xpByLedgerLine(lines, xp)]).toEqual([
    ["day-two", 3],
    ["day-one", 5],
  ]);
});
