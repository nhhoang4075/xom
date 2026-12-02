import { schema } from "@xom/db";
import type { DIRS } from "@xom/protocol/enums";
import { eq } from "drizzle-orm";
import { InsufficientFundsError, NotForSaleError } from "#src/economy/errors.ts";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";

const { items, ledgerEntries, spaceItems } = schema;

type Dir = (typeof DIRS)[number];

export type PurchaseInput = {
  spaceId: string;
  itemKey: string;
  buyerId: string;
  idempotencyKey: string;
  placement?: { tx: number; ty: number; dir?: Dir; zoneId?: string | null } | null;
  voteId?: string | null;
};
export type PurchaseResult = {
  spaceItemId: string;
  ledgerEntryId: string;
  balance: number;
  replayed: boolean;
};

export async function purchaseSpaceItem(
  deps: Pick<Deps, "db">,
  input: PurchaseInput,
): Promise<PurchaseResult> {
  await ensureWallet(deps, { spaceId: input.spaceId }, "coin");
  return deps.db.transaction(async (tx) => {
    const walletId = await walletIdOf(tx, { spaceId: input.spaceId }, "coin");
    const locked = await lockWallets(tx, [walletId]);
    const wallet = locked.get(walletId);
    if (!wallet) throw new Error("wallet vanished");

    const [prior] = await tx
      .select({ entryId: ledgerEntries.id, spaceItemId: spaceItems.id })
      .from(ledgerEntries)
      .leftJoin(spaceItems, eq(spaceItems.ledgerEntryId, ledgerEntries.id))
      .where(eq(ledgerEntries.idempotencyKey, input.idempotencyKey));
    if (prior) {
      if (!prior.spaceItemId) throw new Error("idempotency key reused for a different operation");
      return {
        spaceItemId: prior.spaceItemId,
        ledgerEntryId: prior.entryId,
        balance: wallet.balance,
        replayed: true,
      };
    }

    const [item] = await tx.select().from(items).where(eq(items.itemKey, input.itemKey));
    if (!item || item.kind !== "furniture" || item.price == null || item.retiredAt)
      throw new NotForSaleError(input.itemKey);

    const spaceItemId = Bun.randomUUIDv7();
    const entry = await post(tx, wallet, {
      delta: -item.price,
      reason: "purchase",
      idempotencyKey: input.idempotencyKey,
      refKind: "space_item",
      refId: spaceItemId,
      actorId: input.buyerId,
    });
    await tx.insert(spaceItems).values({
      id: spaceItemId,
      spaceId: input.spaceId,
      itemKey: item.itemKey,
      ...(input.placement
        ? {
            zoneId: input.placement.zoneId ?? null,
            tx: input.placement.tx,
            ty: input.placement.ty,
            dir: input.placement.dir ?? "down",
          }
        : { storedAt: new Date() }),
      placedBy: input.buyerId,
      ledgerEntryId: entry.id,
      voteId: input.voteId ?? null,
    });
    return { spaceItemId, ledgerEntryId: entry.id, balance: wallet.balance, replayed: false };
  });
}
