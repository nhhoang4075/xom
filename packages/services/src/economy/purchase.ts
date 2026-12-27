import { type DbOrTx, schema, type Tx } from "@xom/db";
import type { DIRS } from "@xom/protocol/enums";
import { eq } from "drizzle-orm";
import { NotForSaleError } from "#src/economy/errors.ts";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";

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

export async function purchaseSpaceItem(deps: { db: DbOrTx }, input: PurchaseInput): Promise<PurchaseResult> {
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
    if (item?.kind !== "furniture" || item.price == null || item.retiredAt)
      throw new NotForSaleError(input.itemKey);

    const { entry, spaceItem } = await recordSpacePurchase(tx, wallet, input, item.price);
    return { spaceItemId: spaceItem.id, ledgerEntryId: entry.id, balance: wallet.balance, replayed: false };
  });
}

export async function recordSpacePurchase(
  tx: Tx,
  wallet: typeof schema.wallets.$inferSelect,
  input: PurchaseInput,
  price: number,
) {
  const spaceItemId = Bun.randomUUIDv7();
  const entry = await post(tx, wallet, {
    delta: -price,
    reason: "purchase",
    idempotencyKey: input.idempotencyKey,
    refKind: "space_item",
    refId: spaceItemId,
    actorId: input.buyerId,
  });
  const [spaceItem] = await tx
    .insert(spaceItems)
    .values({
      id: spaceItemId,
      spaceId: input.spaceId,
      itemKey: input.itemKey,
      ...(input.placement
        ? {
            zoneId: input.placement.zoneId ?? null,
            tx: input.placement.tx,
            ty: input.placement.ty,
            dir: input.placement.dir ?? "down",
          }
        : { storedAt: entry.createdAt }),
      placedBy: input.buyerId,
      ledgerEntryId: entry.id,
      voteId: input.voteId ?? null,
    })
    .returning();
  if (!spaceItem) throw new Error("SpaceItem insert returned nothing.");
  return { entry, spaceItem };
}
