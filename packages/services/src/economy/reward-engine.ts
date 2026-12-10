import type { RewardCapStore } from "@xom/core/ports/reward-cap-store";
import {
  applyDailyCap,
  DAY_MS,
  dayKey,
  detectGatherings,
  GATHERING_DEFAULTS,
  isNewAccount,
  REWARD_RULES,
  type RewardReason,
  rewardIdempotencyKey,
  weekIndex,
  withinCountLimit,
  type ZoneVisitInput,
} from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, gte, inArray, isNotNull, lte, ne } from "drizzle-orm";
import { grantReward } from "#src/economy/rewards.ts";
import type { Deps } from "#src/shared/deps.ts";
import { getUserSettings } from "#src/users/settings.ts";

const { gatheringMembers, gatherings, ledgerEntries, spaceMembers, users, wallets, zoneVisits } = schema;

export const DAILY_CAP_TTL_SECONDS = 48 * 3600;
export const WEEKLY_CAP_TTL_SECONDS = 8 * 24 * 3600;
const GATHERING_LOOKBACK_MS = DAY_MS;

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
  refKind?: string;
  refId?: string;
}

export interface ApplyCappedRewardResult {
  userCoins: number;
  fundCoins: number;
  xp: number;
  cappedCoins: number;
  replayed: boolean;
}

export function dailyCapKey(userId: string, atMs: number, timeZone: string, name: string): string {
  const yyyymmdd = dayKey(atMs, timeZone).replaceAll("-", "");
  return `cap:${userId}:${yyyymmdd}:${name}`;
}

export function weeklyCapKey(userId: string, atMs: number, timeZone: string, name: string): string {
  return `cap:${userId}:w${weekIndex(atMs, timeZone)}:${name}`;
}

async function publishWalletChanges(
  deps: Pick<Deps, "db" | "clock" | "ids" | "eventBus">,
  spaceId: string | null,
  idempotencyKey: string,
): Promise<void> {
  const keys = [`${idempotencyKey}:user`, `${idempotencyKey}:fund`, `${idempotencyKey}:xp`];
  const rows = await deps.db
    .select({
      entry: ledgerEntries,
      ownerKind: wallets.ownerKind,
      userId: wallets.userId,
      spaceId: wallets.spaceId,
      currency: wallets.currency,
    })
    .from(ledgerEntries)
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .where(inArray(ledgerEntries.idempotencyKey, keys));

  const nowMs = deps.clock.now().getTime();
  for (const row of rows) {
    const ownerId = row.ownerKind === "user" ? row.userId : row.spaceId;
    if (!ownerId) continue;
    const event: BusEvent = {
      busEventId: deps.ids.uuid(),
      type: "wallet.changed",
      v: 1,
      t: nowMs,
      spaceId,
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
    await deps.eventBus.publish(event);
  }
}

export async function applyCappedReward(
  deps: RewardEngineDeps,
  input: ApplyCappedRewardInput,
): Promise<ApplyCappedRewardResult> {
  const [user] = await deps.db
    .select({ createdAt: users.createdAt })
    .from(users)
    .where(eq(users.id, input.userId))
    .limit(1);
  if (!user) {
    return { userCoins: 0, fundCoins: 0, xp: 0, cappedCoins: 0, replayed: false };
  }

  const { timeZone } = await getUserSettings(deps, input.userId);
  const newAccount = isNewAccount(user.createdAt.getTime(), input.atMs);
  const rule = REWARD_RULES[input.reason];

  let countKey: { key: string; ttl: number } | null = null;
  if (rule.limit?.per === "day") {
    countKey = {
      key: dailyCapKey(input.userId, input.atMs, timeZone, input.reason),
      ttl: DAILY_CAP_TTL_SECONDS,
    };
  } else if (rule.limit?.per === "week") {
    countKey = {
      key: weeklyCapKey(input.userId, input.atMs, timeZone, input.reason),
      ttl: WEEKLY_CAP_TTL_SECONDS,
    };
  }

  if (countKey) {
    const used = await deps.capStore.get(countKey.key);
    if (!withinCountLimit(input.reason, used, newAccount)) {
      return { userCoins: 0, fundCoins: 0, xp: 0, cappedCoins: 0, replayed: false };
    }
  }

  const dailyCoinsKey = dailyCapKey(input.userId, input.atMs, timeZone, "coins");
  const earnedToday = rule.countsTowardDailyCap ? await deps.capStore.get(dailyCoinsKey) : 0;
  const capped = applyDailyCap({
    amount: input.amount,
    reason: input.reason,
    earnedToday,
    newAccount,
  });
  if (capped <= 0) {
    return { userCoins: 0, fundCoins: 0, xp: 0, cappedCoins: 0, replayed: false };
  }

  const granted = await grantReward(deps, {
    userId: input.userId,
    spaceId: input.spaceId,
    reason: input.reason,
    coins: capped,
    xp: capped,
    idempotencyKey: input.idempotencyKey,
    refKind: input.refKind,
    refId: input.refId,
  });

  if (!granted.replayed) {
    if (countKey) await deps.capStore.add(countKey.key, 1, countKey.ttl);
    if (rule.countsTowardDailyCap) {
      await deps.capStore.add(dailyCoinsKey, capped, DAILY_CAP_TTL_SECONDS);
    }
    const rewardEvent: BusEvent = {
      busEventId: deps.ids.uuid(),
      type: "reward.granted",
      v: 1,
      t: deps.clock.now().getTime(),
      spaceId: input.spaceId,
      data: {
        userId: input.userId,
        reason: input.reason,
        coins: granted.userCoins,
        xp: granted.xp,
        fundCoins: granted.fundCoins,
        sourceBusEventId: input.sourceBusEventId,
      },
    };
    await deps.eventBus.publish(rewardEvent);
    await publishWalletChanges(deps, input.spaceId, input.idempotencyKey);
  }

  return {
    userCoins: granted.userCoins,
    fundCoins: granted.fundCoins,
    xp: granted.xp,
    cappedCoins: capped,
    replayed: granted.replayed,
  };
}

function computePeakMembers(visits: readonly ZoneVisitInput[], startedAt: number, endedAt: number): number {
  const points: [number, number][] = [];
  for (const v of visits) {
    const a = Math.max(v.enteredAt, startedAt);
    const b = Math.min(v.leftAt ?? endedAt, endedAt);
    if (b <= a) continue;
    points.push([a, 1], [b, -1]);
  }
  points.sort((x, y) => x[0] - y[0] || x[1] - y[1]);
  let cur = 0;
  let peak = 0;
  for (const [, d] of points) {
    cur += d;
    if (cur > peak) peak = cur;
  }
  return Math.max(GATHERING_DEFAULTS.minPeople, peak);
}

export interface ClosedGathering {
  gatheringId: string;
  spaceId: string;
  zoneId: string;
  startedAt: number;
  endedAt: number;
  rewardedUserIds: string[];
}

export async function closeEndedGatherings(
  deps: RewardEngineDeps,
  input: { spaceId: string; zoneId: string; sourceBusEventId: string; nowMs?: number },
): Promise<{ closed: ClosedGathering[]; hasOngoing: boolean }> {
  const nowMs = input.nowMs ?? deps.clock.now().getTime();
  const since = new Date(nowMs - GATHERING_LOOKBACK_MS);

  const visitRows = await deps.db
    .select({
      userId: zoneVisits.userId,
      zoneId: zoneVisits.zoneId,
      enteredAt: zoneVisits.enteredAt,
      leftAt: zoneVisits.leftAt,
    })
    .from(zoneVisits)
    .innerJoin(
      spaceMembers,
      and(eq(spaceMembers.spaceId, zoneVisits.spaceId), eq(spaceMembers.userId, zoneVisits.userId)),
    )
    .where(
      and(
        eq(zoneVisits.spaceId, input.spaceId),
        eq(zoneVisits.zoneId, input.zoneId),
        ne(spaceMembers.role, "guest"),
        gte(zoneVisits.enteredAt, since),
      ),
    );

  const visits: ZoneVisitInput[] = visitRows.map((v) => ({
    userId: v.userId,
    zoneId: v.zoneId,
    enteredAt: v.enteredAt.getTime(),
    leftAt: v.leftAt ? v.leftAt.getTime() : null,
  }));

  const detected = detectGatherings(visits, nowMs);
  const hasOngoing = detected.some((g) => g.ongoing);
  const closed: ClosedGathering[] = [];

  for (const g of detected) {
    if (g.ongoing) continue;

    const [existing] = await deps.db
      .select({ id: gatherings.id })
      .from(gatherings)
      .where(
        and(
          eq(gatherings.zoneId, input.zoneId),
          lte(gatherings.startedAt, new Date(g.endedAt)),
          gte(gatherings.endedAt, new Date(g.startedAt)),
        ),
      )
      .limit(1);
    if (existing) continue;

    const gatheringId = deps.ids.uuid();
    const peakMembers = computePeakMembers(visits, g.startedAt, g.endedAt);

    await deps.db.transaction(async (tx) => {
      await tx.insert(gatherings).values({
        id: gatheringId,
        spaceId: input.spaceId,
        zoneId: input.zoneId,
        startedAt: new Date(g.startedAt),
        endedAt: new Date(g.endedAt),
        peakMembers,
      });

      if (g.members.length > 0) {
        await tx.insert(gatheringMembers).values(
          g.members.map((m) => {
            const memberVisits = visits.filter((v) => v.userId === m.userId);
            const joinedAt = Math.max(g.startedAt, Math.min(...memberVisits.map((v) => v.enteredAt)));
            const leftAt = Math.min(g.endedAt, Math.max(...memberVisits.map((v) => v.leftAt ?? g.endedAt)));
            return {
              gatheringId,
              userId: m.userId,
              joinedAt: new Date(joinedAt),
              leftAt: new Date(leftAt),
              presentSeconds: Math.floor(m.presentMs / 1000),
            };
          }),
        );
      }
    });

    const rewardedUserIds: string[] = [];
    const gatheringCoins = REWARD_RULES.gathering.coins ?? 15;
    for (const m of g.members) {
      const res = await applyCappedReward(deps, {
        userId: m.userId,
        spaceId: input.spaceId,
        reason: "gathering",
        amount: gatheringCoins,
        idempotencyKey: rewardIdempotencyKey("gathering", gatheringId, m.userId),
        sourceBusEventId: input.sourceBusEventId,
        atMs: g.endedAt,
        refKind: "gathering",
        refId: gatheringId,
      });
      if (res.cappedCoins > 0 && !res.replayed) rewardedUserIds.push(m.userId);
    }

    closed.push({
      gatheringId,
      spaceId: input.spaceId,
      zoneId: input.zoneId,
      startedAt: g.startedAt,
      endedAt: g.endedAt,
      rewardedUserIds,
    });
  }

  return { closed, hasOngoing };
}

export async function rewardCollabContribution(
  deps: RewardEngineDeps,
  input: {
    spaceId: string;
    zoneId: string;
    userId: string;
    atMs: number;
    sourceBusEventId: string;
  },
): Promise<ApplyCappedRewardResult | null> {
  const at = new Date(input.atMs);
  const [match] = await deps.db
    .select({ gatheringId: gatherings.id })
    .from(gatherings)
    .innerJoin(gatheringMembers, eq(gatheringMembers.gatheringId, gatherings.id))
    .where(
      and(
        eq(gatherings.spaceId, input.spaceId),
        eq(gatherings.zoneId, input.zoneId),
        eq(gatheringMembers.userId, input.userId),
        isNotNull(gatherings.endedAt),
        lte(gatherings.startedAt, at),
        gte(gatherings.endedAt, at),
      ),
    )
    .limit(1);

  if (!match) return null;

  const collabCoins = REWARD_RULES.collab_contribution.coins ?? 5;
  return applyCappedReward(deps, {
    userId: input.userId,
    spaceId: input.spaceId,
    reason: "collab_contribution",
    amount: collabCoins,
    idempotencyKey: rewardIdempotencyKey("collab_contribution", match.gatheringId, input.userId),
    sourceBusEventId: input.sourceBusEventId,
    atMs: input.atMs,
    refKind: "gathering",
    refId: match.gatheringId,
  });
}
