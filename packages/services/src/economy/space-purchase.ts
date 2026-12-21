import { getFurniture } from "@xom/core/catalog/items";
import { can, requiresVote, spaceLevel } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type { PurchaseResult, SpacePurchaseRequest } from "@xom/protocol";
import { and, count, eq, isNull } from "drizzle-orm";
import type { z } from "zod";
import { toSpaceItemDto } from "#src/economy/catalog.ts";
import { lockWallets, walletIdOf } from "#src/economy/ledger.ts";
import { recordSpacePurchase } from "#src/economy/purchase.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { items, ledgerEntries, itemPurchasePublications, spaceItems, spaceMembers, spaces, users } = schema;

export async function createSpacePurchase(
  { db }: { db: DbOrTx },
  actorId: string,
  requestedSpaceId: string,
  idempotencyKey: string,
  input: z.output<typeof SpacePurchaseRequest>,
): Promise<PurchaseResult> {
  if (idempotencyKey.length < 8 || idempotencyKey.length > 64) {
    throw new AppError("idempotency_key_missing", "An Idempotency-Key of 8 to 64 characters is required.");
  }
  const key = `createSpacePurchase:${actorId}:${idempotencyKey}`;
  return db.transaction(async (tx) => {
    const [member] = await tx
      .select({ spaceId: spaces.id, role: spaceMembers.role, buyer: users })
      .from(spaceMembers)
      .innerJoin(spaces, eq(spaces.id, spaceMembers.spaceId))
      .innerJoin(users, eq(users.id, spaceMembers.userId))
      .where(
        and(
          eq(spaceMembers.spaceId, requestedSpaceId),
          eq(spaceMembers.userId, actorId),
          isNull(spaces.deletedAt),
        ),
      )
      .for("share", { of: [spaces, spaceMembers] });
    if (!member || !can(member.role, "fund.purchase", { price: 0 })) throw forbidden();

    const { spaceId, buyer } = member;
    const deps = { db: tx };
    await ensureWallet(deps, { spaceId }, "coin");
    const walletId = await walletIdOf(tx, { spaceId }, "coin");
    const wallet = (await lockWallets(tx, [walletId])).get(walletId);
    if (!wallet) throw new Error("Space fund disappeared during purchase.");

    const [prior] = await tx
      .select({ entry: ledgerEntries, spaceItem: spaceItems, fn: items.function })
      .from(ledgerEntries)
      .leftJoin(spaceItems, eq(spaceItems.ledgerEntryId, ledgerEntries.id))
      .leftJoin(items, eq(items.itemKey, spaceItems.itemKey))
      .where(eq(ledgerEntries.idempotencyKey, key));

    if (prior) {
      if (
        prior.entry.walletId !== walletId ||
        prior.entry.reason !== "purchase" ||
        prior.entry.actorId !== actorId ||
        prior.spaceItem?.spaceId !== spaceId ||
        prior.spaceItem.itemKey !== input.itemKey ||
        (input.placement
          ? prior.spaceItem.storedAt !== null ||
            prior.spaceItem.tx !== input.placement.tx ||
            prior.spaceItem.ty !== input.placement.ty ||
            prior.spaceItem.dir !== input.placement.dir
          : prior.spaceItem.storedAt === null)
      ) {
        throw new AppError("idempotency_conflict", "This key was already used for a different purchase.");
      }
      return completedPurchase(prior.entry, prior.spaceItem, prior.fn, buyer);
    }

    const [item] = await tx.select().from(items).where(eq(items.itemKey, input.itemKey)).for("share");
    if (item?.kind !== "furniture" || item.price === null || item.price <= 0 || item.retiredAt) {
      throw notFound("This item is not for sale.");
    }
    const definition = getFurniture(item.itemKey);
    if (!definition || definition.retired || definition.price === null || item.itemKey === "shelf") {
      throw notFound("This item is not for sale.");
    }
    if (requiresVote(item.price)) {
      throw new AppError("vote_required", "Items above 500 Xu require a vote.");
    }
    if (input.placement) {
      throw new AppError("unavailable", "Purchase-time placement is unavailable.");
    }
    if (spaceLevel(wallet.lifetimeEarned).level < item.minSpaceLevel) {
      throw new AppError("level_required", "The space has not reached the required level.");
    }
    if (definition.limit.perSpace !== undefined) {
      const [copies] = await tx
        .select({ total: count() })
        .from(spaceItems)
        .where(and(eq(spaceItems.spaceId, spaceId), eq(spaceItems.itemKey, item.itemKey)));
      if ((copies?.total ?? 0) >= definition.limit.perSpace) {
        throw new AppError("slot_limit_reached", "The space already has the maximum number of this item.");
      }
    }
    if (wallet.balance < item.price) {
      throw new AppError("insufficient_funds", "The fund does not have enough Xu.", {
        balance: wallet.balance,
        required: item.price,
      });
    }

    const { entry, spaceItem } = await recordSpacePurchase(
      tx,
      wallet,
      { spaceId, itemKey: item.itemKey, buyerId: actorId, idempotencyKey: key },
      item.price,
    );
    await tx.insert(itemPurchasePublications).values({ ledgerEntryId: entry.id, buyerId: actorId });
    return completedPurchase(entry, spaceItem, item.function, buyer);
  });
}

function completedPurchase(
  entry: typeof ledgerEntries.$inferSelect,
  spaceItem: typeof spaceItems.$inferSelect,
  fn: (typeof items.$inferSelect)["function"],
  buyer: typeof users.$inferSelect,
): PurchaseResult {
  return {
    outcome: "completed",
    purchase: {
      purchaseId: entry.id,
      itemKey: spaceItem.itemKey,
      walletOwner: "space",
      price: -entry.delta,
      buyer: toUserSummary(buyer),
      spaceItemId: spaceItem.id,
      userItemId: null,
      createdAt: entry.createdAt.toISOString(),
    },
    spaceItem: toSpaceItemDto(spaceItem, fn),
  };
}
