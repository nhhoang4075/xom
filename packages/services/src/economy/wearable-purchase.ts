import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import type { Purchase } from "@xom/protocol/rest";
import { and, eq } from "drizzle-orm";
import { InsufficientFundsError } from "#src/economy/errors.ts";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, conflict, notFound } from "#src/shared/errors.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { items, ledgerEntries, userItems, users } = schema;

export type WearablePurchaseInput = {
  userId: string;
  itemKey: string;
  idempotencyKey: string;
};

type Bought = {
  entry: { id: string; delta: number; balanceAfter: number; createdAt: Date };
  userItemId: string;
  itemKey: string;
  createdAt: Date;
  replayed: boolean;
};

export async function purchaseWearable(
  deps: Pick<Deps, "db" | "eventBus">,
  input: WearablePurchaseInput,
): Promise<Purchase> {
  await ensureWallet(deps, { userId: input.userId }, "coin");
  const bought = await deps.db.transaction(async (tx): Promise<Bought> => {
    const walletId = await walletIdOf(tx, { userId: input.userId }, "coin");
    const wallet = (await lockWallets(tx, [walletId])).get(walletId);
    if (!wallet) throw new Error("wallet vanished");

    const [prior] = await tx
      .select({ entry: ledgerEntries, userItem: userItems })
      .from(ledgerEntries)
      .leftJoin(userItems, eq(userItems.ledgerEntryId, ledgerEntries.id))
      .where(eq(ledgerEntries.idempotencyKey, input.idempotencyKey));
    if (prior) {
      if (!prior.userItem) throw new Error("idempotency key reused for a different operation");
      return {
        entry: prior.entry,
        userItemId: prior.userItem.id,
        itemKey: prior.userItem.itemKey,
        createdAt: prior.userItem.createdAt,
        replayed: true,
      };
    }

    const [item] = await tx.select().from(items).where(eq(items.itemKey, input.itemKey));
    if (item?.kind !== "wearable") throw notFound("Không có kiểu trang phục này.");
    if (item.retiredAt || item.price === null || item.price <= 0)
      throw conflict("Kiểu này không bán.", { itemKey: item.itemKey });

    const [owned] = await tx
      .select({ id: userItems.id })
      .from(userItems)
      .where(and(eq(userItems.userId, input.userId), eq(userItems.itemKey, item.itemKey)));
    if (owned) throw conflict("Bạn đã có kiểu này.", { itemKey: item.itemKey });

    const userItemId = Bun.randomUUIDv7();
    let entry: Awaited<ReturnType<typeof post>>;
    try {
      entry = await post(tx, wallet, {
        delta: -item.price,
        reason: "purchase",
        idempotencyKey: input.idempotencyKey,
        refKind: "user_item",
        refId: userItemId,
        actorId: input.userId,
      });
    } catch (error) {
      if (error instanceof InsufficientFundsError)
        throw new AppError("insufficient_funds", `Bạn không đủ ${error.price} Xu.`, {
          balance: error.balance,
          price: error.price,
        });
      throw error;
    }
    const [row] = await tx
      .insert(userItems)
      .values({ id: userItemId, userId: input.userId, itemKey: item.itemKey, ledgerEntryId: entry.id })
      .returning();
    if (!row) throw new Error("user item insert returned nothing");
    return { entry, userItemId, itemKey: item.itemKey, createdAt: row.createdAt, replayed: false };
  });

  if (!bought.replayed) {
    const walletChanged: BusEvent = {
      busEventId: bought.entry.id,
      type: "wallet.changed",
      v: 1,
      t: bought.entry.createdAt.getTime(),
      spaceId: null,
      data: {
        owner: "user",
        ownerId: input.userId,
        currency: "coin",
        balance: bought.entry.balanceAfter,
        delta: bought.entry.delta,
        reason: "purchase",
        ledgerEntryId: bought.entry.id,
      },
    };
    await deps.eventBus.publish(walletChanged, { deduplicate: true });
  }

  const [buyer] = await deps.db.select().from(users).where(eq(users.id, input.userId));
  if (!buyer) throw notFound("Không tìm thấy người dùng.");
  return {
    purchaseId: bought.entry.id,
    itemKey: bought.itemKey,
    walletOwner: "user",
    price: -bought.entry.delta,
    buyer: toUserSummary(buyer),
    spaceItemId: null,
    userItemId: bought.userItemId,
    createdAt: bought.createdAt.toISOString(),
  };
}
