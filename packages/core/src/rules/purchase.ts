import { getFurniture } from "#src/catalog/items.ts";
import { spaceLevel } from "./progression.ts";
import { HOUR_MS } from "./time.ts";

export const VOTE_PRICE_THRESHOLD = 500;
export const VOTE_DURATION_MS = 72 * HOUR_MS;
export const MAX_OPEN_VOTES = 3;
export const MIN_FUND_CONTRIBUTION = 1;

export function requiresVote(price: number): boolean {
  return price > VOTE_PRICE_THRESHOLD;
}

export const VOTE_MIN_YES_AT_DEADLINE = 3;

export function votesNeeded(eligible: number): number {
  return Math.floor(eligible / 2) + 1;
}

export function minYesAtDeadline(eligible: number): number {
  return Math.min(VOTE_MIN_YES_AT_DEADLINE, votesNeeded(eligible));
}

export type VoteState = "open" | "passed" | "rejected" | "expired";

export function voteOutcome(v: {
  eligible: number;
  yes: number;
  no: number;
  now: number;
  closesAt: number;
}): VoteState {
  if (v.yes >= votesNeeded(v.eligible)) return "passed";
  if (v.no > v.eligible - votesNeeded(v.eligible)) return "rejected";
  if (v.now < v.closesAt) return "open";
  if (v.yes > v.no && v.yes >= minYesAtDeadline(v.eligible)) return "passed";
  if (v.no > 0 && v.no >= v.yes) return "rejected";
  return "expired";
}

export type PlaceCheck =
  | { ok: true }
  | {
      ok: false;
      reason:
        | "unknown_item"
        | "not_for_sale"
        | "level_too_low"
        | "no_slots"
        | "limit_space"
        | "limit_zone"
        | "zone_required"
        | "whiteboard_limit"
        | "insufficient_funds";
    };

export function checkPurchase(input: {
  itemKey: string;
  listing?: { price: number; minSpaceLevel: number };
  placed: boolean;
  totalContributed: number;
  fundBalance: number;
  purchasedPlaced: number;
  sameInSpace: number;
  sameInZone: number;
  zoneId: string | null;
  whiteboards: number;
}): PlaceCheck {
  const item = getFurniture(input.itemKey);
  if (!item) return { ok: false, reason: "unknown_item" };
  if (item.price === null || item.retired) return { ok: false, reason: "not_for_sale" };
  const { price, minSpaceLevel } = input.listing ?? { price: item.price, minSpaceLevel: item.minSpaceLevel };
  const lvl = spaceLevel(input.totalContributed);
  if (lvl.level < minSpaceLevel) return { ok: false, reason: "level_too_low" };
  if (item.zoneOnly && input.zoneId === null) return { ok: false, reason: "zone_required" };
  if (input.placed && input.purchasedPlaced >= lvl.itemSlots) return { ok: false, reason: "no_slots" };
  if (item.limit.perSpace !== undefined && input.sameInSpace >= item.limit.perSpace)
    return { ok: false, reason: "limit_space" };
  if (item.limit.perZone !== undefined && input.zoneId !== null && input.sameInZone >= item.limit.perZone)
    return { ok: false, reason: "limit_zone" };
  if (item.function === "whiteboard" && input.whiteboards >= lvl.whiteboards)
    return { ok: false, reason: "whiteboard_limit" };
  if (input.fundBalance < price) return { ok: false, reason: "insufficient_funds" };
  return { ok: true };
}

export function shelfUpgradePrice(fromLevel: number): number | null {
  const prices = getFurniture("shelf")?.upgradePrices ?? [];
  return prices[fromLevel - 1] ?? null;
}

export const SHELF_CAPACITY: Record<1 | 2 | 3, { files: number; pins: number; projectPdf: boolean }> = {
  1: { files: 20, pins: 0, projectPdf: false },
  2: { files: 60, pins: 3, projectPdf: false },
  3: { files: Number.POSITIVE_INFINITY, pins: 3, projectPdf: true },
};

export function recorderCharge(recordedMs: number): number {
  const hourly = getFurniture("recorder")?.hourlyPrice ?? 0;
  if (recordedMs <= 0) return 0;
  return Math.ceil(recordedMs / HOUR_MS) * hourly;
}
