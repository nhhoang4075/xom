/**
 * Luật kinh tế Xu/XP. Nguồn: spec/02-domain.md §3.
 * Số có chú thích "(đề xuất)" là mặc định, cân bằng lại sau beta.
 */
import type { REWARD_REASONS } from "@xom/protocol/enums";

/** Lý do thưởng Xu/XP: `focus`, `gathering`, `thanks`, `collab_contribution`, `file_shared`, `meetup_hosted`, `meetup_on_time`, `streak`, `quest`. Lấy từ `REWARD_REASONS` của protocol. */
export type RewardReason = (typeof REWARD_REASONS)[number];

/** Tỉ lệ phần trăm (%) mỗi lần thưởng Xu tự vào quỹ xóm (đã chốt: 20%). Xem {@link fundShare}. */
export const FUND_SHARE_PERCENT = 20;

/** Tài khoản tạo dưới số ngày này là "tài khoản mới", có trần thưởng thấp hơn (đã chốt: 3 ngày). */
export const NEW_ACCOUNT_DAYS = 3;

/** Chu kỳ tính giới hạn số lần thưởng: `day` (ngày theo múi giờ của người nhận), `week` (tuần theo múi giờ của người nhận, bắt đầu thứ Hai), `gathering` (mỗi tụ họp). */
export type CapPeriod = "day" | "week" | "gathering";

/** Luật thưởng của một {@link RewardReason}: mức Xu, giới hạn số lần, có tính vào trần ngày không. */
export interface RewardRule {
  /** Xu cho một lần; `null` nghĩa là số Xu tính bằng hàm riêng (focus, streak, quest). */
  coins: number | null;
  /** Số lần tối đa trong một chu kỳ; `null` = không giới hạn số lần. */
  limit: { count: number; per: CapPeriod } | null;
  /** Có tính vào trần Xu ngày chung ({@link DAILY_COIN_CAP}) hay không. */
  countsTowardDailyCap: boolean;
}

/** Bảng luật thưởng theo từng {@link RewardReason}. Số liệu là mặc định, cân bằng lại sau beta (spec 02 §3). */
export const REWARD_RULES: Record<RewardReason, RewardRule> = {
  focus: { coins: null, limit: null, countsTowardDailyCap: true },
  gathering: { coins: 15, limit: { count: 3, per: "day" }, countsTowardDailyCap: true },
  /** Người nhận. Người cho: THANKS_GIVE_PER_DAY; cặp: THANKS_PAIR_PER_DAY. */
  thanks: { coins: 3, limit: { count: 10, per: "day" }, countsTowardDailyCap: true },
  collab_contribution: { coins: 5, limit: { count: 1, per: "gathering" }, countsTowardDailyCap: true },
  file_shared: { coins: 5, limit: { count: 3, per: "week" }, countsTowardDailyCap: true },
  meetup_hosted: { coins: 30, limit: { count: 2, per: "week" }, countsTowardDailyCap: true },
  /** Giới hạn 3 lần/ngày (đề xuất). */
  meetup_on_time: { coins: 5, limit: { count: 3, per: "day" }, countsTowardDailyCap: true },
  streak: { coins: null, limit: { count: 1, per: "day" }, countsTowardDailyCap: false },
  quest: { coins: null, limit: null, countsTowardDailyCap: false },
};

/** Một user được cảm ơn người khác tối đa 5 lần mỗi ngày (đề xuất). */
export const THANKS_GIVE_PER_DAY = 5;
/** A cảm ơn B tối đa 2 lần mỗi ngày (đề xuất, từ PRD v2). */
export const THANKS_PAIR_PER_DAY = 2;
/** Cảm ơn chỉ tính thưởng nếu hai người cùng ở một zone trong 5 phút gần nhất (ms). */
export const THANKS_COPRESENCE_WINDOW_MS = 5 * 60_000;
/** Thưởng `file_shared` cần file được ít nhất 3 người khác mở. */
export const FILE_SHARED_MIN_OPENERS = 3;
/** Khoảng thời gian (7 ngày, ms) kể từ lúc tải lên để đếm {@link FILE_SHARED_MIN_OPENERS}. */
export const FILE_SHARED_WINDOW_MS = 7 * 24 * 3_600_000;
/** Chủ sự kiện được thưởng `meetup_hosted` khi có ít nhất 5 người có mặt (không tính chủ). */
export const MEETUP_HOSTED_MIN_ATTENDEES = 5;

/** Trần Xu mỗi ngày (theo múi giờ của người nhận) cho các lý do có `countsTowardDailyCap`: 150 Xu (đề xuất). */
export const DAILY_COIN_CAP = 150;
/** Trần Xu mỗi ngày của tài khoản mới: 60 Xu (đề xuất). */
export const DAILY_COIN_CAP_NEW_ACCOUNT = 60;
/** Tài khoản mới nhận cảm ơn tính thưởng tối đa 5 lần mỗi ngày (đề xuất). */
export const THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT = 5;

/** Tài khoản có còn là "tài khoản mới" tại `now` không (tạo chưa quá {@link NEW_ACCOUNT_DAYS} ngày). Cả hai đối số là epoch ms. */
export function isNewAccount(accountCreatedAt: number, now: number): boolean {
  return now - accountCreatedAt < NEW_ACCOUNT_DAYS * 24 * 3_600_000;
}

// ---------------------------------------------------------------- focus

/** Biểu giá Xu tập trung theo số phút được tính trong một ngày (theo múi giờ của người nhận): bậc đủ rồi bậc giảm dần. */
export interface FocusRate {
  /** Số phút đầu trong ngày tính đủ giá (phút). */
  fullMinutes: number;
  /** Ở bậc đủ giá: 1 Xu mỗi bấy nhiêu phút. */
  fullMinutesPerCoin: number;
  /** Mốc phút (trong ngày) mà sau đó không còn Xu nào. */
  taperUntilMinutes: number;
  /** Ở bậc giảm dần: 1 Xu mỗi bấy nhiêu phút. */
  taperMinutesPerCoin: number;
}

/** Biểu giá Xu tập trung thường: 1 Xu mỗi 5 phút trong 3 giờ đầu, rồi 1 Xu mỗi 10 phút tới 5 giờ, sau đó 0. Mốc 5 phút/3 giờ đã chốt; mức giảm và trần là đề xuất. */
export const FOCUS_RATE: FocusRate = {
  fullMinutes: 180,
  fullMinutesPerCoin: 5,
  taperUntilMinutes: 300,
  taperMinutesPerCoin: 10,
};

/** Biểu giá của tài khoản mới (< 3 ngày): chỉ 2 giờ đầu, 1 Xu mỗi 5 phút, không có bậc giảm dần (đề xuất). */
export const FOCUS_RATE_NEW_ACCOUNT: FocusRate = {
  fullMinutes: 120,
  fullMinutesPerCoin: 5,
  taperUntilMinutes: 120,
  taperMinutesPerCoin: 10,
};

/** Tổng Xu tập trung của cả ngày khi đã có `minutes` phút được tính. Tăng dần theo phút, không vượt {@link focusDailyCap}. */
export function focusCoinsForDayMinutes(minutes: number, rate: FocusRate = FOCUS_RATE): number {
  const m = Math.max(0, Math.floor(minutes));
  const full = Math.floor(Math.min(m, rate.fullMinutes) / rate.fullMinutesPerCoin);
  const taperMinutes = Math.max(0, Math.min(m, rate.taperUntilMinutes) - rate.fullMinutes);
  return full + Math.floor(taperMinutes / rate.taperMinutesPerCoin);
}

/** Trần Xu tập trung một ngày theo biểu giá `rate`: 36 + 12 = 48 Xu (thường), 24 Xu (tài khoản mới). */
export function focusDailyCap(rate: FocusRate = FOCUS_RATE): number {
  return focusCoinsForDayMinutes(rate.taperUntilMinutes, rate);
}

/**
 * Xu cho một phiên tập trung (hoặc một lát phiên trong một ngày theo múi giờ của người nhận). `minutesBeforeToday` = phút đã được tính trước đó trong ngày, `minutes` = phút của lát này.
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
  return focusCoinsForDayMinutes(after, rate) - focusCoinsForDayMinutes(before, rate);
}

// ---------------------------------------------------------------- chia quỹ, XP

/** Phần Xu vào quỹ xóm: 20% làm tròn nửa lên (1 và 2 thành 0, 3 thành 1, 5 thành 1, 15 thành 3, 30 thành 6, 48 thành 10). */
export function fundShare(amount: number): number {
  if (amount <= 0) return 0;
  return Math.floor((amount * FUND_SHARE_PERCENT + 50) / 100);
}

/** Kết quả chia một lần thưởng giữa ví user, quỹ xóm và XP, do {@link splitReward} trả về. */
export interface RewardSplit {
  /** Xu vào ví user. */
  userCoins: number;
  /** Xu vào quỹ xóm (0 nếu thưởng không gắn với space nào). */
  fundCoins: number;
  /** XP của user = toàn bộ Xu gộp, không bị trừ phần quỹ. */
  xp: number;
}

/** Chia `amount` Xu gộp thành phần user, phần quỹ xóm (nếu `hasSpace`) và XP. Worker gọi khi ghi sổ thưởng. */
export function splitReward(amount: number, hasSpace: boolean): RewardSplit {
  const gross = Math.max(0, Math.floor(amount));
  const fundCoins = hasSpace ? fundShare(gross) : 0;
  return { userCoins: gross - fundCoins, fundCoins, xp: gross };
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
  const cap = input.newAccount ? DAILY_COIN_CAP_NEW_ACCOUNT : DAILY_COIN_CAP;
  return Math.max(0, Math.min(amount, cap - input.earnedToday));
}

/** Còn được thưởng thêm một lần nữa trong chu kỳ không (`usedCount` = số lần đã cấp trong chu kỳ). Tài khoản mới nhận `thanks` có mức riêng. */
export function withinCountLimit(reason: RewardReason, usedCount: number, newAccount = false): boolean {
  const limit = REWARD_RULES[reason].limit;
  if (!limit) return true;
  const count = reason === "thanks" && newAccount ? THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT : limit.count;
  return usedCount < count;
}

// ---------------------------------------------------------------- idempotency

/**
 * Khoá idempotency của dòng sổ thưởng, suy ra từ nguồn (`reason:refId:userId`), không do client gửi (trừ mua: dùng `Idempotency-Key` của request).
 * Dòng quỹ và dòng XP thêm hậu tố `:fund`, `:xp`.
 */
export function rewardIdempotencyKey(reason: RewardReason, refId: string, userId: string): string {
  return `${reason}:${refId}:${userId}`;
}
