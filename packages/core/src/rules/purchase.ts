/**
 * Luật mua đồ bằng quỹ xóm và bình chọn. Nguồn: spec/02-domain.md §3.8–3.9.
 */
import { getFurniture } from "#src/catalog/items.ts";
import { spaceLevel } from "./progression.ts";
import { HOUR_MS } from "./time.ts";

/** Món giá > 500 Xu cần bình chọn (đã chốt). Đúng 500 thì không cần. */
export const VOTE_PRICE_THRESHOLD = 500;
/** Thời hạn một cuộc bình chọn: 72 giờ (ms) (đề xuất). */
export const VOTE_DURATION_MS = 72 * HOUR_MS;
/** Một space có tối đa 3 cuộc bình chọn mở cùng lúc (đề xuất). */
export const MAX_OPEN_VOTES = 3;
/** Một lần góp vào quỹ tối thiểu 1 Xu (đề xuất). */
export const MIN_FUND_CONTRIBUTION = 1;

/** Giá `price` (Xu) có phải qua bình chọn không (> {@link VOTE_PRICE_THRESHOLD}). */
export function requiresVote(price: number): boolean {
  return price > VOTE_PRICE_THRESHOLD;
}

/** Số phiếu "đồng ý" cần để thông qua: quá nửa số người đủ quyền bỏ phiếu (`eligible`). */
export function votesNeeded(eligible: number): number {
  return Math.floor(eligible / 2) + 1;
}

/** Trạng thái bình chọn (Vote): `open` (đang mở), `passed` (thông qua), `rejected` (bị bác), `expired` (hết hạn). Trạng thái `cancelled` do người dùng huỷ nằm ngoài hàm tính này. */
export type VoteState = "open" | "passed" | "rejected" | "expired";

/**
 * Kết quả bình chọn tại `now`. `eligible` chốt lúc tạo bình chọn (owner/admin/member, tài khoản ≥ 3 ngày).
 * Đóng sớm khi đủ phiếu đồng ý, hoặc khi không còn cách nào đủ.
 */
export function voteOutcome(v: {
  eligible: number;
  yes: number;
  no: number;
  now: number;
  closesAt: number;
}): VoteState {
  const need = votesNeeded(v.eligible);
  if (v.yes >= need) return "passed";
  const remaining = Math.max(0, v.eligible - v.yes - v.no);
  if (v.yes + remaining < need) return "rejected";
  if (v.now >= v.closesAt) return "expired";
  return "open";
}

/**
 * Kết quả {@link checkPurchase}: được phép, hoặc bị từ chối kèm `reason`:
 * - `unknown_item`: không có trong catalog
 * - `not_for_sale`: không bán (giá `null` hoặc đã ngừng)
 * - `level_too_low`: cấp xóm chưa đủ
 * - `no_slots`: hết ô đặt đồ
 * - `limit_space` / `limit_zone`: quá số bản cho phép trong xóm / trong phòng
 * - `zone_required`: món này phải đặt trong một zone
 * - `whiteboard_limit`: hết suất bảng trắng của cấp
 * - `insufficient_funds`: quỹ không đủ Xu
 */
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

/**
 * Kiểm tra một lần mua/đặt đồ bằng quỹ (chưa kiểm tra quyền: xem permissions.ts). Service mua đồ gọi trước khi trừ quỹ.
 * Các số đếm do caller truyền vào từ `space_items` hiện tại.
 */
export function checkPurchase(input: {
  itemKey: string;
  totalContributed: number;
  fundBalance: number;
  /** Số đồ mua (không builtin) đang đặt trong space. */
  purchasedPlaced: number;
  sameInSpace: number;
  sameInZone: number;
  /** Đặt vào zone nào (null = ngoài mọi zone). */
  zoneId: string | null;
  /** Tổng bảng trắng hiện có (kể cả builtin). */
  whiteboards: number;
}): PlaceCheck {
  const item = getFurniture(input.itemKey);
  if (!item) return { ok: false, reason: "unknown_item" };
  if (item.price === null || item.retired) return { ok: false, reason: "not_for_sale" };
  const lvl = spaceLevel(input.totalContributed);
  if (lvl.level < item.minSpaceLevel) return { ok: false, reason: "level_too_low" };
  if (item.zoneOnly && input.zoneId === null) return { ok: false, reason: "zone_required" };
  if (input.purchasedPlaced >= lvl.itemSlots) return { ok: false, reason: "no_slots" };
  if (item.limit.perSpace !== undefined && input.sameInSpace >= item.limit.perSpace)
    return { ok: false, reason: "limit_space" };
  if (item.limit.perZone !== undefined && input.zoneId !== null && input.sameInZone >= item.limit.perZone)
    return { ok: false, reason: "limit_zone" };
  if (item.function === "whiteboard" && input.whiteboards >= lvl.whiteboards)
    return { ok: false, reason: "whiteboard_limit" };
  if (input.fundBalance < item.price) return { ok: false, reason: "insufficient_funds" };
  return { ok: true };
}

/** Giá (Xu) nâng kệ tài liệu từ cấp `fromLevel` lên cấp kế tiếp; `null` nếu đã tối đa. */
export function shelfUpgradePrice(fromLevel: number): number | null {
  const prices = getFurniture("shelf")?.upgradePrices ?? [];
  return prices[fromLevel - 1] ?? null;
}

/** Sức chứa kệ tài liệu theo cấp 1-3 (đã chốt): `files` số file (20, 60, không giới hạn), `pins` số ghim tường (0, 3, 3), `projectPdf` có chiếu PDF được không. */
export const SHELF_CAPACITY: Record<1 | 2 | 3, { files: number; pins: number; projectPdf: boolean }> = {
  1: { files: 20, pins: 0, projectPdf: false },
  2: { files: 60, pins: 3, projectPdf: false },
  3: { files: Number.POSITIVE_INFINITY, pins: 3, projectPdf: true },
};

/** Phí máy quay (Xu) cho `recordedMs` mili giây đã ghi: tính theo giá mỗi giờ (50 Xu), làm tròn lên theo giờ bắt đầu (đề xuất). */
export function recorderCharge(recordedMs: number): number {
  const hourly = getFurniture("recorder")?.hourlyPrice ?? 0;
  if (recordedMs <= 0) return 0;
  return Math.ceil(recordedMs / HOUR_MS) * hourly;
}
