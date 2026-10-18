import { describe, expect, test } from "bun:test";
import {
  checkPurchase,
  recorderCharge,
  requiresVote,
  shelfUpgradePrice,
  voteOutcome,
  votesNeeded,
} from "#src/rules/purchase.ts";

const base = {
  itemKey: "potted_plant",
  totalContributed: 0,
  fundBalance: 1000,
  purchasedPlaced: 0,
  sameInSpace: 0,
  sameInZone: 0,
  zoneId: null as string | null,
  whiteboards: 1,
};

describe("bình chọn", () => {
  test("> 500 mới cần bình chọn", () => {
    expect(requiresVote(500)).toBe(false);
    expect(requiresVote(501)).toBe(true);
  });
  test("quá nửa", () => {
    expect(votesNeeded(1)).toBe(1);
    expect(votesNeeded(4)).toBe(3);
    expect(votesNeeded(5)).toBe(3);
  });
  test("kết quả", () => {
    const v = { eligible: 6, yes: 0, no: 0, now: 0, closesAt: 100 };
    expect(voteOutcome({ ...v, yes: 4 })).toBe("passed");
    expect(voteOutcome({ ...v, yes: 3 })).toBe("open");
    expect(voteOutcome({ ...v, yes: 2, no: 3 })).toBe("rejected");
    expect(voteOutcome({ ...v, yes: 3, no: 3 })).toBe("rejected");
    expect(voteOutcome({ ...v, yes: 3, now: 100 })).toBe("expired");
  });
});

describe("checkPurchase", () => {
  test("hợp lệ", () => expect(checkPurchase(base)).toEqual({ ok: true }));
  test("không bán", () =>
    expect(checkPurchase({ ...base, itemKey: "cabinet" })).toEqual({ ok: false, reason: "not_for_sale" }));
  test("không có món", () =>
    expect(checkPurchase({ ...base, itemKey: "x" })).toEqual({ ok: false, reason: "unknown_item" }));
  test("hết ô đặt đồ ở cấp 1 (12)", () => {
    expect(checkPurchase({ ...base, purchasedPlaced: 11 }).ok).toBe(true);
    expect(checkPurchase({ ...base, purchasedPlaced: 12 })).toEqual({ ok: false, reason: "no_slots" });
    expect(checkPurchase({ ...base, purchasedPlaced: 12, totalContributed: 1500 }).ok).toBe(true);
  });
  test("kệ phải đặt trong zone, 1 kệ/zone", () => {
    expect(checkPurchase({ ...base, itemKey: "shelf" })).toEqual({ ok: false, reason: "zone_required" });
    expect(checkPurchase({ ...base, itemKey: "shelf", zoneId: "z", sameInZone: 1 })).toEqual({
      ok: false,
      reason: "limit_zone",
    });
  });
  test("bảng trắng theo cấp xóm", () => {
    expect(checkPurchase({ ...base, itemKey: "whiteboard" })).toEqual({
      ok: false,
      reason: "whiteboard_limit",
    });
    expect(checkPurchase({ ...base, itemKey: "whiteboard", totalContributed: 1500 }).ok).toBe(true);
  });
  test("máy quay cần cấp 2", () => {
    expect(checkPurchase({ ...base, itemKey: "recorder", zoneId: "z" })).toEqual({
      ok: false,
      reason: "level_too_low",
    });
  });
  test("không đủ quỹ (đúng bằng giá vẫn mua được)", () => {
    expect(checkPurchase({ ...base, fundBalance: 29 })).toEqual({ ok: false, reason: "insufficient_funds" });
    expect(checkPurchase({ ...base, fundBalance: 30 }).ok).toBe(true);
  });
  test("bảng danh vọng 1/space", () => {
    expect(checkPurchase({ ...base, itemKey: "fame_board", sameInSpace: 1 })).toEqual({
      ok: false,
      reason: "limit_space",
    });
  });
});

test("nâng kệ và phí máy quay", () => {
  expect(shelfUpgradePrice(1)).toBe(300);
  expect(shelfUpgradePrice(2)).toBe(600);
  expect(shelfUpgradePrice(3)).toBeNull();
  expect(recorderCharge(0)).toBe(0);
  expect(recorderCharge(1)).toBe(50);
  expect(recorderCharge(3_600_000)).toBe(50);
  expect(recorderCharge(3_600_001)).toBe(100);
});
