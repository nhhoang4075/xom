import { type DbOrTx, schema } from "@xom/db";
import { type Currency, lockWallets, post, type WalletOwner, walletIdOf } from "#src/economy/ledger.ts";
import type { Deps } from "#src/shared/deps.ts";

const { wallets } = schema;

export async function ensureWallet(
  deps: { db: DbOrTx },
  owner: WalletOwner,
  currency: Currency,
): Promise<void> {
  const values =
    "userId" in owner
      ? { ownerKind: "user" as const, userId: owner.userId, currency }
      : { ownerKind: "space" as const, spaceId: owner.spaceId, currency };
  await deps.db.insert(wallets).values(values).onConflictDoNothing();
}

export type AdjustWalletInput = {
  owner: WalletOwner;
  currency: Currency;
  delta: number;
  idempotencyKey: string;
  actorId?: string | null;
};

export async function adjustWallet(deps: Pick<Deps, "db">, input: AdjustWalletInput) {
  await ensureWallet(deps, input.owner, input.currency);
  return deps.db.transaction(async (tx) => {
    const walletId = await walletIdOf(tx, input.owner, input.currency);
    const w = (await lockWallets(tx, [walletId])).get(walletId);
    if (!w) throw new Error("wallet vanished");
    const entry = await post(tx, w, {
      delta: input.delta,
      reason: "adjustment",
      idempotencyKey: input.idempotencyKey,
      actorId: input.actorId ?? null,
    });
    return { entryId: entry.id, balance: w.balance };
  });
}
