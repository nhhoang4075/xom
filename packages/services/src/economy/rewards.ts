import { type RewardReason, splitReward } from "@xom/core/rules";
import { type DbOrTx, schema, type Tx } from "@xom/db";
import { asc, eq, inArray, sql } from "drizzle-orm";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";

const { ledgerEntries, rewardExaminations, wallets } = schema;

export type RewardInput = {
  userId: string;
  spaceId: string | null;
  reason: RewardReason;
  coins: number;
  xp: number;
  idempotencyKey: string;
  refKind?: string;
  refId?: string;
};
export type RewardResult = { userCoins: number; fundCoins: number; xp: number; replayed: boolean };

function rewardLedgerKeys(idempotencyKey: string) {
  return {
    user: `${idempotencyKey}:user`,
    fund: `${idempotencyKey}:fund`,
    xp: `${idempotencyKey}:xp`,
  };
}

export async function readReward(db: DbOrTx, idempotencyKey: string) {
  const keys = rewardLedgerKeys(idempotencyKey);
  const entries = await db
    .select({
      entry: ledgerEntries,
      ownerKind: wallets.ownerKind,
      userId: wallets.userId,
      spaceId: wallets.spaceId,
      currency: wallets.currency,
    })
    .from(ledgerEntries)
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .where(inArray(ledgerEntries.idempotencyKey, Object.values(keys)))
    .orderBy(asc(ledgerEntries.idempotencyKey));
  if (entries.length === 0) return null;

  const delta = (key: string) => entries.find(({ entry }) => entry.idempotencyKey === key)?.entry.delta ?? 0;
  return {
    entries,
    coinsEntry: entries.find(({ entry }) => entry.idempotencyKey === keys.user)?.entry,
    result: { userCoins: delta(keys.user), fundCoins: delta(keys.fund), xp: delta(keys.xp) },
  };
}

export async function rewardWasExamined(db: DbOrTx, idempotencyKey: string): Promise<boolean> {
  const [row] = await db
    .select({ idempotencyKey: rewardExaminations.idempotencyKey })
    .from(rewardExaminations)
    .where(eq(rewardExaminations.idempotencyKey, idempotencyKey))
    .limit(1);
  return Boolean(row);
}

async function lockRewardKey(tx: Tx, idempotencyKey: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`reward:${idempotencyKey}`}, 0))`);
}

export async function recordZeroReward(deps: Pick<Deps, "db">, idempotencyKey: string) {
  return deps.db.transaction(async (tx) => {
    await lockRewardKey(tx, idempotencyKey);
    const reward = await readReward(tx, idempotencyKey);
    if (reward) return { reward, replayed: true };
    const [inserted] = await tx
      .insert(rewardExaminations)
      .values({ idempotencyKey })
      .onConflictDoNothing()
      .returning({ idempotencyKey: rewardExaminations.idempotencyKey });
    return { reward: null, replayed: !inserted };
  });
}

export async function grantReward(deps: Pick<Deps, "db">, r: RewardInput): Promise<RewardResult> {
  const { userCoins, fundCoins } = splitReward(r.coins, Boolean(r.spaceId), r.reason);
  const { db } = deps;
  await ensureWallet(deps, { userId: r.userId }, "coin");
  await ensureWallet(deps, { userId: r.userId }, "xp");
  if (r.spaceId && fundCoins > 0) await ensureWallet(deps, { spaceId: r.spaceId }, "coin");

  return db.transaction(async (tx) => {
    await lockRewardKey(tx, r.idempotencyKey);
    if (await rewardWasExamined(tx, r.idempotencyKey)) {
      return { userCoins: 0, fundCoins: 0, xp: 0, replayed: true };
    }
    const userCoinsId = await walletIdOf(tx, { userId: r.userId }, "coin");
    const userXpId = await walletIdOf(tx, { userId: r.userId }, "xp");
    const fundId = r.spaceId && fundCoins > 0 ? await walletIdOf(tx, { spaceId: r.spaceId }, "coin") : null;
    const locked = await lockWallets(tx, [userCoinsId, userXpId, ...(fundId ? [fundId] : [])]);

    const prior = await readReward(tx, r.idempotencyKey);
    if (prior) return { ...prior.result, replayed: true };

    const base = { refKind: r.refKind, refId: r.refId };
    const keys = rewardLedgerKeys(r.idempotencyKey);
    const get = (id: string) => {
      const w = locked.get(id);
      if (!w) throw new Error("wallet vanished");
      return w;
    };
    if (userCoins > 0)
      await post(tx, get(userCoinsId), {
        ...base,
        delta: userCoins,
        reason: r.reason,
        idempotencyKey: keys.user,
      });
    if (fundId)
      await post(tx, get(fundId), {
        ...base,
        delta: fundCoins,
        reason: "fund_share",
        idempotencyKey: keys.fund,
        actorId: r.userId,
      });
    if (r.xp > 0)
      await post(tx, get(userXpId), {
        ...base,
        delta: r.xp,
        reason: r.reason,
        idempotencyKey: keys.xp,
      });
    return { userCoins, fundCoins, xp: r.xp, replayed: false };
  });
}
