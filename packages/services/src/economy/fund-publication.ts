import type { Logger } from "@xom/core/ports/logger";
import { type DbOrTx, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq, isNotNull, sql } from "drizzle-orm";
import type { Deps } from "#src/shared/deps.ts";
import { sha256Hex } from "#src/shared/hash.ts";

const { itemPurchasePublications, ledgerEntries, spaceItems, walletChanges, wallets } = schema;

const PUBLISH_INTERVAL_MS = 1000;
type PublicationDeps = Pick<Deps, "db" | "eventBus"> & { logger: Logger };

function walletChangedEvent(
  entry: typeof ledgerEntries.$inferSelect,
  wallet: typeof wallets.$inferSelect,
  ownerId: string,
  spaceId: string | null,
): Extract<BusEvent, { type: "wallet.changed" }> {
  return {
    busEventId: entry.id,
    type: "wallet.changed",
    v: 1,
    t: entry.createdAt.getTime(),
    spaceId,
    data: {
      owner: wallet.ownerKind,
      ownerId,
      currency: wallet.currency,
      balance: entry.balanceAfter,
      delta: entry.delta,
      reason: entry.reason,
      ledgerEntryId: entry.id,
    },
  };
}

export async function publishWalletChanges({ db, eventBus, logger }: PublicationDeps): Promise<void> {
  const rows = await db
    .select({ entry: ledgerEntries, wallet: wallets })
    .from(walletChanges)
    .innerJoin(ledgerEntries, eq(walletChanges.ledgerEntryId, ledgerEntries.id))
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .orderBy(walletChanges.ledgerEntryId)
    .limit(100);

  await Promise.all(
    rows.map(async ({ entry, wallet }) => {
      const ownerId = wallet.ownerKind === "user" ? wallet.userId : wallet.spaceId;
      if (!ownerId) return;
      try {
        await eventBus.publish(walletChangedEvent(entry, wallet, ownerId, entry.refId), {
          deduplicate: true,
        });
        await db.delete(walletChanges).where(eq(walletChanges.ledgerEntryId, entry.id));
      } catch (error) {
        logger.error("Wallet change publication failed", { ledgerEntryId: entry.id, error });
      }
    }),
  );
}

export async function publishSpacePurchases({ db, eventBus, logger }: PublicationDeps): Promise<void> {
  const rows = await db
    .select({
      entry: ledgerEntries,
      wallet: wallets,
      item: { id: spaceItems.id, itemKey: spaceItems.itemKey, spaceId: spaceItems.spaceId },
      buyerId: itemPurchasePublications.buyerId,
    })
    .from(itemPurchasePublications)
    .innerJoin(ledgerEntries, eq(itemPurchasePublications.ledgerEntryId, ledgerEntries.id))
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .innerJoin(spaceItems, eq(spaceItems.ledgerEntryId, ledgerEntries.id))
    .orderBy(itemPurchasePublications.ledgerEntryId)
    .limit(100);

  await Promise.all(
    rows.map(async ({ entry, wallet, item, buyerId }) => {
      const walletEvent = walletChangedEvent(entry, wallet, item.spaceId, item.spaceId);
      const itemEvent: BusEvent = {
        busEventId: item.id,
        type: "item.purchased",
        v: 1,
        t: walletEvent.t,
        spaceId: item.spaceId,
        data: {
          purchaseId: entry.id,
          itemKey: item.itemKey,
          kind: "furniture",
          buyerId,
          walletOwner: "space",
          price: -entry.delta,
          spaceItemId: item.id,
          userItemId: null,
        },
      };
      try {
        await eventBus.publish(itemEvent, { deduplicate: true });
        await eventBus.publish(walletEvent, { deduplicate: true });
        await db.delete(itemPurchasePublications).where(eq(itemPurchasePublications.ledgerEntryId, entry.id));
      } catch (error) {
        logger.error("SpaceItem purchase publication failed", { ledgerEntryId: entry.id, error });
      }
    }),
  );
}

export async function spaceLevelChangedBusEventId(ledgerEntryId: string): Promise<string> {
  const hash = await sha256Hex(`space.level_changed:${ledgerEntryId}`);
  return `${ledgerEntryId.slice(0, 15)}${hash.slice(0, 3)}-8${hash.slice(3, 6)}-${hash.slice(6, 18)}`;
}

export async function publishSpaceLevelChanges({ db, eventBus, logger }: PublicationDeps): Promise<void> {
  const rows = await db
    .select({ id: wallets.id, spaceId: wallets.spaceId, levels: wallets.pendingSpaceLevels })
    .from(wallets)
    .where(isNotNull(wallets.pendingSpaceLevels))
    .orderBy(wallets.id)
    .limit(100);
  await Promise.all(
    rows.map(async ({ id, spaceId, levels }) => {
      if (!spaceId || !levels) return;
      try {
        for (const level of levels) {
          const event: BusEvent = {
            busEventId: await spaceLevelChangedBusEventId(level.ledgerEntryId),
            type: "space.level_changed",
            v: 1,
            t: level.t,
            spaceId,
            data: { spaceLevel: level.spaceLevel },
          };
          await eventBus.publish(event, { deduplicate: true });
          await clearPublishedLevel(db, id, level.ledgerEntryId);
        }
      } catch (error) {
        logger.error("SpaceLevel publication failed", { spaceId, error });
      }
    }),
  );
}

async function clearPublishedLevel(db: DbOrTx, walletId: string, ledgerEntryId: string) {
  await db
    .update(wallets)
    .set({ pendingSpaceLevels: sql`NULLIF(${wallets.pendingSpaceLevels} - 0, '[]'::jsonb)` })
    .where(
      sql`${wallets.id} = ${walletId} AND ${wallets.pendingSpaceLevels}->0->>'ledgerEntryId' = ${ledgerEntryId}`,
    );
}

export function startFundPublication(deps: PublicationDeps, type: "wallet.changed" | "space.level_changed") {
  const publish = async () => {
    if (type === "wallet.changed") {
      const results = await Promise.allSettled([publishWalletChanges(deps), publishSpacePurchases(deps)]);
      for (const result of results) {
        if (result.status === "rejected") throw result.reason;
      }
    } else {
      await publishSpaceLevelChanges(deps);
    }
  };
  let running: Promise<void> | undefined;
  const poll = () => {
    if (running) return;
    running = publish()
      .catch((error) => deps.logger.error("Fund publication poll failed", { type, error }))
      .finally(() => {
        running = undefined;
      });
  };
  const timer = setInterval(poll, PUBLISH_INTERVAL_MS);
  poll();
  return {
    async stop() {
      clearInterval(timer);
      await running;
    },
  };
}
