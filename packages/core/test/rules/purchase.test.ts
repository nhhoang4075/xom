import { describe, expect, test } from "bun:test";
import {
  checkPurchase,
  minYesAtDeadline,
  recorderCharge,
  requiresVote,
  shelfUpgradePrice,
  voteOutcome,
  votesNeeded,
} from "#src/rules/purchase.ts";

const base = {
  itemKey: "potted_plant",
  placed: true,
  totalContributed: 0,
  fundBalance: 1000,
  purchasedPlaced: 0,
  sameInSpace: 0,
  sameInZone: 0,
  zoneId: null as string | null,
  whiteboards: 1,
};

describe("vote", () => {
  test("over 500 needs a vote", () => {
    expect(requiresVote(500)).toBe(false);
    expect(requiresVote(501)).toBe(true);
  });
  test("more than half", () => {
    expect(votesNeeded(1)).toBe(1);
    expect(votesNeeded(4)).toBe(3);
    expect(votesNeeded(5)).toBe(3);
  });
  test("deadline minimum is 3, fewer only for lists under 4", () => {
    expect(minYesAtDeadline(1)).toBe(1);
    expect(minYesAtDeadline(2)).toBe(2);
    expect(minYesAtDeadline(3)).toBe(2);
    expect(minYesAtDeadline(4)).toBe(3);
    expect(minYesAtDeadline(40)).toBe(3);
  });
  test("passes early with more than half", () => {
    const v = { eligible: 6, yes: 0, no: 0, now: 0, closesAt: 100 };
    expect(voteOutcome({ ...v, yes: 4 })).toBe("passed");
    expect(voteOutcome({ ...v, yes: 3 })).toBe("open");
    expect(voteOutcome({ ...v, eligible: 1, yes: 1 })).toBe("passed");
  });
  test("rejected early once it can no longer pass", () => {
    const v = { eligible: 6, yes: 0, no: 0, now: 0, closesAt: 100 };
    expect(voteOutcome({ ...v, yes: 2, no: 3 })).toBe("rejected");
    expect(voteOutcome({ ...v, yes: 3, no: 3 })).toBe("rejected");
    expect(voteOutcome({ ...v, yes: 1, no: 2 })).toBe("open");
    expect(voteOutcome({ ...v, eligible: 5, yes: 1, no: 3 })).toBe("rejected");
    expect(voteOutcome({ ...v, eligible: 5, yes: 1, no: 2 })).toBe("open");
  });
  test("at the deadline only ballots cast count", () => {
    const v = { eligible: 40, yes: 0, no: 0, now: 100, closesAt: 100 };
    expect(voteOutcome({ ...v, yes: 3 })).toBe("passed");
    expect(voteOutcome({ ...v, yes: 5, no: 4 })).toBe("passed");
    expect(voteOutcome({ ...v, yes: 4, no: 4 })).toBe("rejected");
    expect(voteOutcome({ ...v, yes: 3, no: 5 })).toBe("rejected");
    expect(voteOutcome({ ...v, yes: 2 })).toBe("expired");
    expect(voteOutcome({ ...v, yes: 1 })).toBe("expired");
    expect(voteOutcome(v)).toBe("expired");
    expect(voteOutcome({ ...v, eligible: 2, yes: 1 })).toBe("expired");
    expect(voteOutcome({ ...v, eligible: 3, yes: 1, no: 1 })).toBe("rejected");
  });
});

describe("checkPurchase", () => {
  test("valid", () => expect(checkPurchase(base)).toEqual({ ok: true }));
  test("not for sale", () =>
    expect(checkPurchase({ ...base, itemKey: "cabinet" })).toEqual({ ok: false, reason: "not_for_sale" }));
  test("unknown item", () =>
    expect(checkPurchase({ ...base, itemKey: "x" })).toEqual({ ok: false, reason: "unknown_item" }));
  test("no item slots left at level 1 (12)", () => {
    expect(checkPurchase({ ...base, purchasedPlaced: 11 }).ok).toBe(true);
    expect(checkPurchase({ ...base, purchasedPlaced: 12 })).toEqual({ ok: false, reason: "no_slots" });
    expect(checkPurchase({ ...base, purchasedPlaced: 12, totalContributed: 1500 }).ok).toBe(true);
  });
  test("an item bought into storage takes no slot", () =>
    expect(checkPurchase({ ...base, placed: false, purchasedPlaced: 12 })).toEqual({ ok: true }));
  test("a projector must be placed in a zone, 1 per zone", () => {
    const projector = { ...base, itemKey: "projector" };
    expect(checkPurchase({ ...projector, placed: false })).toEqual({ ok: false, reason: "zone_required" });
    expect(checkPurchase({ ...projector, zoneId: "z" })).toEqual({ ok: true });
    expect(checkPurchase({ ...projector, zoneId: "z", sameInZone: 1 })).toEqual({
      ok: false,
      reason: "limit_zone",
    });
  });
  test("a shop listing decides the price and the level", () => {
    expect(checkPurchase({ ...base, fundBalance: 30, listing: { price: 31, minSpaceLevel: 1 } })).toEqual({
      ok: false,
      reason: "insufficient_funds",
    });
    expect(checkPurchase({ ...base, listing: { price: 30, minSpaceLevel: 2 } })).toEqual({
      ok: false,
      reason: "level_too_low",
    });
  });
  test("shelf must be placed in a zone, 1 shelf per zone", () => {
    expect(checkPurchase({ ...base, itemKey: "shelf" })).toEqual({ ok: false, reason: "zone_required" });
    expect(checkPurchase({ ...base, itemKey: "shelf", zoneId: "z", sameInZone: 1 })).toEqual({
      ok: false,
      reason: "limit_zone",
    });
  });
  test("whiteboards by space level, also when bought into storage", () => {
    expect(checkPurchase({ ...base, itemKey: "whiteboard", placed: false })).toEqual({
      ok: false,
      reason: "whiteboard_limit",
    });
    expect(checkPurchase({ ...base, itemKey: "whiteboard" })).toEqual({
      ok: false,
      reason: "whiteboard_limit",
    });
    expect(checkPurchase({ ...base, itemKey: "whiteboard", totalContributed: 1500 }).ok).toBe(true);
  });
  test("the built-in recorder cannot be bought at any space level", () => {
    for (const totalContributed of [0, 1500, 1_000_000]) {
      expect(checkPurchase({ ...base, itemKey: "recorder", zoneId: "z", totalContributed })).toEqual({
        ok: false,
        reason: "not_for_sale",
      });
    }
  });
  test("insufficient funds (exactly the price can still be bought)", () => {
    expect(checkPurchase({ ...base, fundBalance: 29 })).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(checkPurchase({ ...base, fundBalance: 30 }).ok).toBe(true);
  });
  test("fame board: 1 per space", () => {
    expect(checkPurchase({ ...base, itemKey: "fame_board", sameInSpace: 1 })).toEqual({
      ok: false,
      reason: "limit_space",
    });
  });
});

test("shelf upgrade and recorder fee", () => {
  expect(shelfUpgradePrice(1)).toBe(300);
  expect(shelfUpgradePrice(2)).toBe(600);
  expect(shelfUpgradePrice(3)).toBeNull();
  expect(recorderCharge(0)).toBe(0);
  expect(recorderCharge(1)).toBe(50);
  expect(recorderCharge(3_600_000)).toBe(50);
  expect(recorderCharge(3_600_001)).toBe(100);
});
