/**
 * Luật kinh tế Xu/XP. Nguồn: spec/02-domain.md §3.
 * Số có chú thích "(đề xuất)" là mặc định, cân bằng lại sau beta.
 */
import type { REWARD_REASONS } from "../../../protocol/src/enums.ts";

export type RewardReason = (typeof REWARD_REASONS)[number];

/** Tỉ lệ mỗi lần thưởng tự vào quỹ xóm (đã chốt: 20%). */
export const FUND_SHARE_PERCENT = 20;

/** Tài khoản dưới số ngày này là "tài khoản mới", trần thấp hơn (đã chốt: 3 ngày). */
export const NEW_ACCOUNT_DAYS = 3;

export type CapPeriod = "day" | "week" | "gathering";

export interface RewardRule {
  /** Xu cho một lần; `null` nghĩa là số Xu tính bằng hàm riêng (focus, streak, quest). */
  xu: number | null;
  /** Số lần tối đa trong một chu kỳ; `null` = không giới hạn số lần. */
  limit: { count: number; per: CapPeriod } | null;
  /** Có tính vào trần Xu ngày chung hay không. */
  countsTowardDailyCap: boolean;
}

export const REWARD_RULES: Record<RewardReason, RewardRule> = {
  focus: { xu: null, limit: null, countsTowardDailyCap: true },
  gathering: { xu: 15, limit: { count: 3, per: "day" }, countsTowardDailyCap: true },
  /** Người nhận. Người cho: THANKS_GIVE_PER_DAY; cặp: THANKS_PAIR_PER_DAY. */
  thanks: { xu: 3, limit: { count: 10, per: "day" }, countsTowardDailyCap: true },
  collab_contribution: { xu: 5, limit: { count: 1, per: "gathering" }, countsTowardDailyCap: true },
  file_shared: { xu: 5, limit: { count: 3, per: "week" }, countsTowardDailyCap: true },
  meetup_hosted: { xu: 30, limit: { count: 2, per: "week" }, countsTowardDailyCap: true },
  /** Giới hạn 3 lần/ngày (đề xuất). */
  meetup_on_time: { xu: 5, limit: { count: 3, per: "day" }, countsTowardDailyCap: true },
  streak: { xu: null, limit: { count: 1, per: "day" }, countsTowardDailyCap: false },
  quest: { xu: null, limit: null, countsTowardDailyCap: false },
};

export const THANKS_GIVE_PER_DAY = 5;
/** A cảm ơn B tối đa 2 lần/ngày (đề xuất, từ PRD v2). */
export const THANKS_PAIR_PER_DAY = 2;
/** Hai người phải cùng ở một zone trong 5 phút gần nhất. */
export const THANKS_COPRESENCE_WINDOW_MS = 5 * 60_000;
/** File được ≥ 3 người khác mở trong 7 ngày kể từ lúc tải lên. */
export const FILE_SHARED_MIN_OPENERS = 3;
export const FILE_SHARED_WINDOW_MS = 7 * 24 * 3_600_000;
/** Chủ sự kiện được thưởng khi có ≥ 5 người có mặt (không tính chủ). */
export const MEETUP_HOSTED_MIN_ATTENDEES = 5;

/** Trần Xu/ngày cho các lý do có `countsTowardDailyCap` (đề xuất). */
export const DAILY_XU_CAP = 150;
export const DAILY_XU_CAP_NEW_ACCOUNT = 60;
/** Tài khoản mới nhận cảm ơn tối đa 5 lần/ngày (đề xuất). */
export const THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT = 5;

export function isNewAccount(accountCreatedAt: number, now: number): boolean {
  return now - accountCreatedAt < NEW_ACCOUNT_DAYS * 24 * 3_600_000;
}

// ---------------------------------------------------------------- focus

export interface FocusRate {
  /** Phút đầu trong ngày tính đủ: 1 Xu mỗi `fullMinutesPerXu` phút. */
  fullMinutes: number;
  fullMinutesPerXu: number;
  /** Từ `fullMinutes` tới `taperUntilMinutes`: 1 Xu mỗi `taperMinutesPerXu` phút. Sau đó 0. */
  taperUntilMinutes: number;
  taperMinutesPerXu: number;
}

/** Đã chốt: 1 Xu / 5 phút, giảm dần sau 3 giờ/ngày. Mức giảm và trần là đề xuất. */
export const FOCUS_RATE: FocusRate = {
  fullMinutes: 180,
  fullMinutesPerXu: 5,
  taperUntilMinutes: 300,
  taperMinutesPerXu: 10,
};

/** Tài khoản mới (< 3 ngày): chỉ 2 giờ đầu, không có bậc giảm dần (đề xuất). */
export const FOCUS_RATE_NEW_ACCOUNT: FocusRate = {
  fullMinutes: 120,
  fullMinutesPerXu: 5,
  taperUntilMinutes: 120,
  taperMinutesPerXu: 10,
};

/** Tổng Xu tập trung của cả ngày khi đã có `minutes` phút được tính. Tăng dần, không vượt trần. */
export function focusXuForDayMinutes(minutes: number, rate: FocusRate = FOCUS_RATE): number {
  const m = Math.max(0, Math.floor(minutes));
  const full = Math.floor(Math.min(m, rate.fullMinutes) / rate.fullMinutesPerXu);
  const taperMinutes = Math.max(0, Math.min(m, rate.taperUntilMinutes) - rate.fullMinutes);
  return full + Math.floor(taperMinutes / rate.taperMinutesPerXu);
}

/** Trần Xu tập trung một ngày: 36 + 12 = 48 (thường), 24 (tài khoản mới). */
export function focusDailyCap(rate: FocusRate = FOCUS_RATE): number {
  return focusXuForDayMinutes(rate.taperUntilMinutes, rate);
}

/**
 * Xu cho một phiên (hoặc một lát phiên trong một ngày VN).
 * Tính theo hiệu luỹ kế để không lệch do làm tròn khi một ngày có nhiều phiên.
 */
export function focusReward(input: {
  minutesBeforeToday: number;
  minutes: number;
  newAccount?: boolean;
}): number {
  const rate = input.newAccount ? FOCUS_RATE_NEW_ACCOUNT : FOCUS_RATE;
  const before = Math.max(0, Math.floor(input.minutesBeforeToday));
  const after = before + Math.max(0, Math.floor(input.minutes));
  return focusXuForDayMinutes(after, rate) - focusXuForDayMinutes(before, rate);
}

// ---------------------------------------------------------------- chia quỹ, XP

/** 20% làm tròn nửa lên: 1→0, 2→0, 3→1, 5→1, 15→3, 30→6, 48→10. */
export function fundShare(amount: number): number {
  if (amount <= 0) return 0;
  return Math.floor((amount * FUND_SHARE_PERCENT + 50) / 100);
}

export interface RewardSplit {
  /** Xu vào ví user. */
  userXu: number;
  /** Xu vào quỹ xóm (0 nếu thưởng không gắn với space nào). */
  fundXu: number;
  /** XP của user = toàn bộ Xu gộp, không bị trừ phần quỹ. */
  xp: number;
}

export function splitReward(amount: number, hasSpace: boolean): RewardSplit {
  const gross = Math.max(0, Math.floor(amount));
  const fundXu = hasSpace ? fundShare(gross) : 0;
  return { userXu: gross - fundXu, fundXu, xp: gross };
}

/**
 * Áp trần Xu ngày chung. `earnedToday` = tổng Xu gộp đã nhận hôm nay từ các lý do tính trần.
 * Trả số Xu gộp thực được cấp (có thể 0).
 */
export function applyDailyCap(input: {
  amount: number;
  reason: RewardReason;
  earnedToday: number;
  newAccount?: boolean;
}): number {
  const amount = Math.max(0, Math.floor(input.amount));
  if (!REWARD_RULES[input.reason].countsTowardDailyCap) return amount;
  const cap = input.newAccount ? DAILY_XU_CAP_NEW_ACCOUNT : DAILY_XU_CAP;
  return Math.max(0, Math.min(amount, cap - input.earnedToday));
}

/** Còn được thưởng thêm lần nữa trong chu kỳ không (`usedCount` = số lần đã cấp trong chu kỳ). */
export function withinCountLimit(reason: RewardReason, usedCount: number, newAccount = false): boolean {
  const limit = REWARD_RULES[reason].limit;
  if (!limit) return true;
  const count = reason === "thanks" && newAccount ? THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT : limit.count;
  return usedCount < count;
}

// ---------------------------------------------------------------- idempotency

/**
 * Khoá idempotency suy ra từ nguồn, không do client gửi (trừ mua: dùng `Idempotency-Key` của request).
 * Dòng quỹ và dòng XP thêm hậu tố `:fund`, `:xp`.
 */
export function rewardIdempotencyKey(reason: RewardReason, refId: string, userId: string): string {
  return `${reason}:${refId}:${userId}`;
}
