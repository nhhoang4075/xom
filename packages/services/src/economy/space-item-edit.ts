import { getFurniture } from "@xom/core/catalog/items";
import type { EventBus } from "@xom/core/ports/event-bus";
import { can, spaceLevel } from "@xom/core/rules";
import { isEditableItem } from "@xom/core/rules/item-placement";
import { type DbOrTx, schema, type Tx } from "@xom/db";
import type { MoveSpaceItemRequest, SpaceItem } from "@xom/protocol";
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import type { z } from "zod";
import { toSpaceItemDto } from "#src/economy/catalog.ts";
import { validateItemPlacement } from "#src/economy/item-placement.ts";
import { lockWallets, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";

const { items, recordings, spaceItems, spaceMembers, spaces } = schema;

type EditDeps = { db: DbOrTx; eventBus: EventBus } & Pick<Deps, "clock" | "ids">;

async function lockEditableItem(
  tx: Tx,
  actorId: string,
  spaceItemId: string,
  action: "item.move" | "item.store",
) {
  const [found] = await tx
    .select({ spaceId: spaceItems.spaceId, role: spaceMembers.role })
    .from(spaceItems)
    .innerJoin(spaces, and(eq(spaces.id, spaceItems.spaceId), isNull(spaces.deletedAt)))
    .innerJoin(
      spaceMembers,
      and(eq(spaceMembers.spaceId, spaceItems.spaceId), eq(spaceMembers.userId, actorId)),
    )
    .where(eq(spaceItems.id, spaceItemId));
  if (!found) throw notFound("Item not found.");
  if (!can(found.role, action)) throw forbidden();

  await ensureWallet({ db: tx }, { spaceId: found.spaceId }, "coin");
  const walletId = await walletIdOf(tx, { spaceId: found.spaceId }, "coin");
  const wallet = (await lockWallets(tx, [walletId])).get(walletId);
  if (!wallet) throw new Error("Space fund disappeared during item editing.");

  const [row] = await tx
    .select({ spaceItem: spaceItems, fn: items.function })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey))
    .where(eq(spaceItems.id, spaceItemId))
    .for("update", { of: spaceItems });
  if (!row) throw notFound("Item not found.");
  if (!isEditableItem(row.spaceItem)) throw forbidden();

  const [live] = await tx
    .select({ id: recordings.id })
    .from(recordings)
    .where(and(eq(recordings.spaceItemId, spaceItemId), inArray(recordings.status, ["pending", "recording"])))
    .limit(1);
  if (live) throw new AppError("conflict", "The camera is recording.");
  return { ...row, wallet };
}

export async function moveSpaceItem(
  deps: EditDeps,
  actorId: string,
  spaceItemId: string,
  placement: z.output<typeof MoveSpaceItemRequest>,
): Promise<SpaceItem> {
  const moved = await deps.db.transaction(async (tx) => {
    const { spaceItem, fn, wallet } = await lockEditableItem(tx, actorId, spaceItemId, "item.move");
    const definition = getFurniture(spaceItem.itemKey);
    if (!definition) throw notFound("Item not found.");
    const zoneId = await validateItemPlacement(
      { db: tx },
      { spaceId: spaceItem.spaceId, item: definition, placement, excludeSpaceItemId: spaceItemId },
    );
    const others = await tx
      .select({ itemKey: spaceItems.itemKey, zoneId: spaceItems.zoneId, builtin: spaceItems.builtin })
      .from(spaceItems)
      .where(
        and(
          eq(spaceItems.spaceId, spaceItem.spaceId),
          isNull(spaceItems.storedAt),
          ne(spaceItems.id, spaceItemId),
        ),
      );
    if (
      spaceItem.storedAt !== null &&
      others.filter((other) => !other.builtin).length >= spaceLevel(wallet.lifetimeEarned).itemSlots
    )
      throw new AppError("slot_limit_reached", "The space has no free item slot.", { reason: "no_slots" });
    if (
      definition.limit.perZone !== undefined &&
      zoneId !== null &&
      others.filter((other) => other.itemKey === spaceItem.itemKey && other.zoneId === zoneId).length >=
        definition.limit.perZone
    )
      throw new AppError("slot_limit_reached", "The room already has the maximum number of this item.", {
        reason: "limit_zone",
      });
    const [updated] = await tx
      .update(spaceItems)
      .set({
        tx: placement.tx,
        ty: placement.ty,
        dir: placement.dir,
        zoneId,
        storedAt: null,
        updatedAt: deps.clock.now(),
      })
      .where(eq(spaceItems.id, spaceItemId))
      .returning();
    if (!updated) throw notFound("Item not found.");
    return { dto: toSpaceItemDto(updated, fn), spaceId: spaceItem.spaceId };
  });
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    v: 1,
    t: deps.clock.now().getTime(),
    type: "item.moved",
    spaceId: moved.spaceId,
    data: {
      spaceItemId,
      tx: placement.tx,
      ty: placement.ty,
      dir: placement.dir,
      zoneId: moved.dto.zoneId,
    },
  });
  return moved.dto;
}

export async function storeSpaceItem(deps: EditDeps, actorId: string, spaceItemId: string): Promise<void> {
  const spaceId = await deps.db.transaction(async (tx) => {
    const { spaceItem } = await lockEditableItem(tx, actorId, spaceItemId, "item.store");
    if (spaceItem.builtin) throw new AppError("conflict", "A built-in item cannot be stored.");
    if (spaceItem.storedAt === null)
      await tx
        .update(spaceItems)
        .set({ storedAt: deps.clock.now(), tx: null, ty: null, zoneId: null, updatedAt: deps.clock.now() })
        .where(eq(spaceItems.id, spaceItemId));
    return spaceItem.spaceId;
  });
  await deps.eventBus.publish({
    busEventId: deps.ids.uuid(),
    v: 1,
    t: deps.clock.now().getTime(),
    type: "item.removed",
    spaceId,
    data: { spaceItemId },
  });
}
