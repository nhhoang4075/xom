import { BUS_RETENTION_MS } from "@xom/core/ports/event-bus";
import type { RewardCapCounter, RewardCapEntry, RewardCapStore } from "@xom/core/ports/reward-cap-store";
import {
  applyDailyCap,
  DAY_MS,
  dayKey,
  isNewAccount,
  REWARD_RULES,
  type RewardReason,
  weekIndex,
  withinCountLimit,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import { grantReward, readReward, recordZeroReward, rewardWasExamined } from "#src/economy/rewards.ts";
import type { Deps } from "#src/shared/deps.ts";
import { sha256Hex } from "#src/shared/hash.ts";
import { getUserSettings } from "#src/users/settings.ts";

const { users } = schema;

export const DAILY_CAP_TTL_SECONDS = 48 * 3600;
export const WEEKLY_CAP_TTL_SECONDS = 8 * 24 * 3600;
const REWARD_RETENTION_SECONDS = (BUS_RETENTION_MS + DAY_MS) / 1000;
export const GATHERING_CHECK_WINDOW_MS = 5 * DAY_MS;

export type RewardEngineDeps = Pick<Deps, "db" | "clock" | "ids" | "eventBus"> & {
  capStore: RewardCapStore;
};

export interface ApplyCappedRewardInput {
  userId: string;
  spaceId: string | null;
  reason: RewardReason;
  amount: number;
  idempotencyKey: string;
  sourceBusEventId: string;
  atMs: number;
  expiresAtMs?: number;
  recoveryOnly?: boolean;
  refKind?: string;
  refId?: string;
}

export interface ApplyCappedRewardResult {
  userCoins: number;
  fundCoins: number;
  xp: number;
  cappedCoins: number;
  replayed: boolean;
  expired?: true;
}

export function dailyCapKey(userId: string, atMs: number, timeZone: string, name: string): string {
  const yyyymmdd = dayKey(atMs, timeZone).replaceAll("-", "");
  return `cap:${userId}:${yyyymmdd}:${name}`;
}

export function weeklyCapKey(userId: string, atMs: number, timeZone: string, name: string): string {
  const index = weekIndex(atMs, timeZone);
  const thursday = new Date(index * 7 * DAY_MS);
  const year = thursday.getUTCFullYear();
  const firstWeek = weekIndex(Date.UTC(year, 0, 4), "UTC");
  const week = String(index - firstWeek + 1).padStart(2, "0");
  return `cap:${userId}:${year}${week}:${name}`;
}

async function rewardGrantedBusEventId(ledgerEntryId: string): Promise<string> {
  const hash = await sha256Hex(`reward.granted:${ledgerEntryId}`);
  return `${ledgerEntryId.slice(0, 15)}${hash.slice(0, 3)}-8${hash.slice(3, 6)}-${hash.slice(6, 18)}`;
}

async function publishReward(
  deps: Pick<RewardEngineDeps, "eventBus">,
  input: ApplyCappedRewardInput,
  reward: NonNullable<Awaited<ReturnType<typeof readReward>>>,
): Promise<void> {
  const { coinsEntry, entries, result } = reward;
  if (!coinsEntry) throw new Error("Reward is missing its user coin entry");

  const rewardGranted: BusEvent = {
    busEventId: await rewardGrantedBusEventId(coinsEntry.id),
    type: "reward.granted",
    v: 1,
    t: coinsEntry.createdAt.getTime(),
    spaceId: input.spaceId,
    data: {
      userId: input.userId,
      reason: input.reason,
      coins: result.userCoins,
      xp: result.xp,
      fundCoins: result.fundCoins,
      sourceBusEventId: input.sourceBusEventId,
    },
  };
  await deps.eventBus.publish(rewardGranted, { deduplicate: true });

  for (const row of entries) {
    const ownerId = row.ownerKind === "user" ? row.userId : row.spaceId;
    if (!ownerId) continue;
    const walletChanged: BusEvent = {
      busEventId: row.entry.id,
      type: "wallet.changed",
      v: 1,
      t: row.entry.createdAt.getTime(),
      spaceId: input.spaceId,
      data: {
        owner: row.ownerKind,
        ownerId,
        currency: row.currency,
        balance: row.entry.balanceAfter,
        delta: row.entry.delta,
        reason: row.entry.reason,
        ledgerEntryId: row.entry.id,
      },
    };
    await deps.eventBus.publish(walletChanged, { deduplicate: true });
  }
}

function getCountCounter(
  { userId, atMs, reason }: ApplyCappedRewardInput,
  timeZone: string,
): RewardCapCounter | undefined {
  switch (REWARD_RULES[reason].limit?.per) {
    case "day":
      return dailyCounter(dailyCapKey(userId, atMs, timeZone, reason));
    case "week":
      return { key: weeklyCapKey(userId, atMs, timeZone, reason), ttlSeconds: WEEKLY_CAP_TTL_SECONDS };
    default:
      return undefined;
  }
}

function dailyCounter(key: string): RewardCapCounter {
  return {
    key,
    ttlSeconds: DAILY_CAP_TTL_SECONDS,
    retained: { key: `${key}:retained`, ttlSeconds: REWARD_RETENTION_SECONDS },
  };
}

async function reserveReward(deps: RewardEngineDeps, input: ApplyCappedRewardInput, receipt: RewardCapEntry) {
  const { userId, atMs, reason, expiresAtMs } = input;
  const expired = () => expiresAtMs !== undefined && deps.clock.now().getTime() >= expiresAtMs;
  if (expired()) return null;
  const expiration = expiresAtMs === undefined ? {} : { expiresAtMs };

  const [user] = await deps.db
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const settings = user && (await getUserSettings(deps, userId, atMs));
  if (expired()) return null;
  if (!user || !settings) return deps.capStore.reserve({ receipt, ...expiration }, () => 0);

  const { timeZone } = settings;
  const newAccount = isNewAccount(user.createdAt.getTime(), atMs);
  const count = getCountCounter(input, timeZone);
  const coins = REWARD_RULES[reason].countsTowardDailyCap
    ? dailyCounter(dailyCapKey(userId, atMs, timeZone, "coins"))
    : undefined;

  return deps.capStore.reserve({ receipt, count, coins, ...expiration }, (usedCount, earnedToday) => {
    if (count && !withinCountLimit(reason, usedCount, newAccount)) return 0;
    return applyDailyCap({ amount: input.amount, reason, earnedToday, newAccount });
  });
}

function zeroReward(replayed: boolean): ApplyCappedRewardResult {
  return { userCoins: 0, fundCoins: 0, xp: 0, cappedCoins: 0, replayed };
}

function expiredReward(): ApplyCappedRewardResult {
  return { ...zeroReward(false), expired: true };
}

export async function applyCappedReward(
  deps: RewardEngineDeps,
  input: ApplyCappedRewardInput,
): Promise<ApplyCappedRewardResult> {
  const { idempotencyKey } = input;
  if (await rewardWasExamined(deps.db, idempotencyKey)) return zeroReward(true);

  let reward = await readReward(deps.db, idempotencyKey);
  let replayed = Boolean(reward);
  if (!reward) {
    const receipt = { key: `cap:${idempotencyKey}:receipt`, ttlSeconds: REWARD_RETENTION_SECONDS };
    const reservation = input.recoveryOnly ? null : await reserveReward(deps, input, receipt);
    const coins = reservation?.coins ?? (await deps.capStore.readReceipt(receipt.key));
    if (coins === null) return expiredReward();
    if (coins === 0) {
      const examined = await recordZeroReward(deps, idempotencyKey);
      if (!examined.reward) return zeroReward(examined.replayed || (reservation?.replayed ?? true));
      reward = examined.reward;
      replayed = true;
    } else {
      const granted = await grantReward(deps, { ...input, coins, xp: coins });
      if (granted.xp === 0) return zeroReward(true);
      replayed = granted.replayed;
      reward = await readReward(deps.db, idempotencyKey);
      if (!reward) throw new Error("Reward ledger entries are missing after granting");
    }
  }

  await publishReward(deps, input, reward);
  const { userCoins, fundCoins, xp } = reward.result;
  return { userCoins, fundCoins, xp, cappedCoins: userCoins + fundCoins, replayed };
}
