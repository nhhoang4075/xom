import type { REWARD_REASONS } from "@xom/protocol/enums";

export type RewardReason = (typeof REWARD_REASONS)[number];

export const FUND_SHARE_PERCENT = 20;

export const NEW_ACCOUNT_DAYS = 3;

export type CapPeriod = "day" | "week" | "gathering";

export interface RewardRule {
  coins: number | null;
  limit: { count: number; per: CapPeriod } | null;
  countsTowardDailyCap: boolean;
}

export const REWARD_RULES: Record<RewardReason, RewardRule> = {
  focus: { coins: null, limit: null, countsTowardDailyCap: true },
  gathering: { coins: 15, limit: { count: 3, per: "day" }, countsTowardDailyCap: true },
  thanks: { coins: 3, limit: { count: 10, per: "day" }, countsTowardDailyCap: true },
  collab_contribution: { coins: 5, limit: { count: 1, per: "gathering" }, countsTowardDailyCap: true },
  file_shared: { coins: 5, limit: { count: 3, per: "week" }, countsTowardDailyCap: true },
  meetup_hosted: { coins: 30, limit: { count: 2, per: "week" }, countsTowardDailyCap: true },
  meetup_on_time: { coins: 5, limit: { count: 3, per: "day" }, countsTowardDailyCap: true },
  streak: { coins: null, limit: { count: 1, per: "day" }, countsTowardDailyCap: false },
  quest: { coins: null, limit: null, countsTowardDailyCap: false },
};

export const THANKS_GIVE_PER_DAY = 5;
export const THANKS_PAIR_PER_DAY = 2;
export const THANKS_COPRESENCE_WINDOW_MS = 5 * 60_000;
export const COLLAB_CONTRIBUTION_MIN_UPDATES = 20;
export const FILE_SHARED_MIN_OPENERS = 3;
export const FILE_SHARED_WINDOW_MS = 7 * 24 * 3_600_000;
export const MEETUP_HOSTED_MIN_ATTENDEES = 5;

export const DAILY_COIN_CAP = 150;
export const REWARD_DATA_RETENTION_DAYS = 30;
export const DAILY_COIN_CAP_NEW_ACCOUNT = 60;
export const THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT = 5;

export function isNewAccount(accountCreatedAt: number, now: number): boolean {
  return now - accountCreatedAt < NEW_ACCOUNT_DAYS * 24 * 3_600_000;
}

export interface FocusRate {
  fullMinutes: number;
  fullMinutesPerCoin: number;
  taperUntilMinutes: number;
  taperMinutesPerCoin: number;
}

export const FOCUS_RATE: FocusRate = {
  fullMinutes: 180,
  fullMinutesPerCoin: 5,
  taperUntilMinutes: 300,
  taperMinutesPerCoin: 10,
};

export const FOCUS_RATE_NEW_ACCOUNT: FocusRate = {
  fullMinutes: 120,
  fullMinutesPerCoin: 5,
  taperUntilMinutes: 120,
  taperMinutesPerCoin: 10,
};

export function focusCoinsForDayMinutes(minutes: number, rate: FocusRate = FOCUS_RATE): number {
  const m = Math.max(0, Math.floor(minutes));
  const full = Math.floor(Math.min(m, rate.fullMinutes) / rate.fullMinutesPerCoin);
  const taperMinutes = Math.max(0, Math.min(m, rate.taperUntilMinutes) - rate.fullMinutes);
  return full + Math.floor(taperMinutes / rate.taperMinutesPerCoin);
}

export function focusDailyCap(rate: FocusRate = FOCUS_RATE): number {
  return focusCoinsForDayMinutes(rate.taperUntilMinutes, rate);
}

export function focusReward(input: {
  minutesBeforeToday: number;
  minutes: number;
  newAccount?: boolean;
}): number {
  const rate = input.newAccount ? FOCUS_RATE_NEW_ACCOUNT : FOCUS_RATE;
  const before = Math.max(0, input.minutesBeforeToday);
  const after = before + Math.max(0, input.minutes);
  return focusCoinsForDayMinutes(after, rate) - focusCoinsForDayMinutes(before, rate);
}

export function fundShare(amount: number): number {
  if (amount <= 0) return 0;
  return Math.floor((amount * FUND_SHARE_PERCENT + 50) / 100);
}

export interface RewardSplit {
  userCoins: number;
  fundCoins: number;
  xp: number;
}

export function splitReward(amount: number, hasSpace: boolean, reason?: RewardReason): RewardSplit {
  const gross = Math.max(0, Math.floor(amount));
  const fundCoins = hasSpace && reason !== "thanks" ? fundShare(gross) : 0;
  return { userCoins: gross - fundCoins, fundCoins, xp: gross };
}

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

export function withinCountLimit(reason: RewardReason, usedCount: number, newAccount = false): boolean {
  const limit = REWARD_RULES[reason].limit;
  if (!limit) return true;
  const count = reason === "thanks" && newAccount ? THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT : limit.count;
  return usedCount < count;
}

export function rewardIdempotencyKey(reason: RewardReason, refId: string, userId: string): string {
  return `${reason}:${refId}:${userId}`;
}

export function thanksCapReached(
  given: number,
  pair: number,
  received: number,
  newAccount: boolean,
): boolean {
  return (
    given >= THANKS_GIVE_PER_DAY ||
    pair >= THANKS_PAIR_PER_DAY ||
    received >= (newAccount ? THANKS_RECEIVE_PER_DAY_NEW_ACCOUNT : (REWARD_RULES.thanks.limit?.count ?? 0))
  );
}

export function thanksCoPresence(
  a: readonly { zoneId: string; enteredAt: number; leftAt: number | null }[],
  b: readonly { zoneId: string; enteredAt: number; leftAt: number | null }[],
  at: number,
): string | undefined {
  return a
    .flatMap((x) =>
      b
        .filter((y) => y.zoneId === x.zoneId)
        .map((y) => ({
          zoneId: x.zoneId,
          until: Math.min(at, x.leftAt ?? at, y.leftAt ?? at),
          from: Math.max(at - THANKS_COPRESENCE_WINDOW_MS, x.enteredAt, y.enteredAt),
        })),
    )
    .filter((x) => x.until >= x.from)
    .sort((x, y) => y.until - x.until)[0]?.zoneId;
}
