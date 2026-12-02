import { splitReward } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { REWARD_REASONS } from "@xom/protocol/enums";
import { inArray } from "drizzle-orm";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";

const { ledgerEntries } = schema;

type RewardReason = (typeof REWARD_REASONS)[number];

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

export async function grantReward(deps: Pick<Deps, "db">, r: RewardInput): Promise<RewardResult> {
  const { userCoins, fundCoins } = splitReward(r.coins, Boolean(r.spaceId));
  const { db } = deps;
  await ensureWallet(deps, { userId: r.userId }, "coin");
  await ensureWallet(deps, { userId: r.userId }, "xp");
  if (r.spaceId && fundCoins > 0) await ensureWallet(deps, { spaceId: r.spaceId }, "coin");

  return db.transaction(async (tx) => {
    const userCoinsId = await walletIdOf(tx, { userId: r.userId }, "coin");
    const userXpId = await walletIdOf(tx, { userId: r.userId }, "xp");
    const fundId = r.spaceId && fundCoins > 0 ? await walletIdOf(tx, { spaceId: r.spaceId }, "coin") : null;
    const locked = await lockWallets(tx, [userCoinsId, userXpId, ...(fundId ? [fundId] : [])]);

    const [prior] = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        inArray(ledgerEntries.idempotencyKey, [
          `${r.idempotencyKey}:user`,
          `${r.idempotencyKey}:fund`,
          `${r.idempotencyKey}:xp`,
        ]),
      )
      .limit(1);
    if (prior) return { userCoins, fundCoins, xp: r.xp, replayed: true };

    const base = { refKind: r.refKind, refId: r.refId };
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
        idempotencyKey: `${r.idempotencyKey}:user`,
      });
    if (fundId)
      await post(tx, get(fundId), {
        ...base,
        delta: fundCoins,
        reason: "fund_share",
        idempotencyKey: `${r.idempotencyKey}:fund`,
        actorId: r.userId,
      });
    if (r.xp > 0)
      await post(tx, get(userXpId), {
        ...base,
        delta: r.xp,
        reason: r.reason,
        idempotencyKey: `${r.idempotencyKey}:xp`,
      });
    return { userCoins, fundCoins, xp: r.xp, replayed: false };
  });
}
