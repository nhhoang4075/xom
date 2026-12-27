import { schema } from "@xom/db";
import { and, asc, eq, isNotNull, isNull } from "drizzle-orm";
import { toSpaceItemDto } from "#src/economy/catalog.ts";
import type { Deps } from "#src/shared/deps.ts";

const { items, spaceItems } = schema;

function placedSpaceItems({ db }: Pick<Deps, "db">) {
  return db
    .select({ spaceItem: spaceItems, fn: items.function })
    .from(spaceItems)
    .innerJoin(items, eq(items.itemKey, spaceItems.itemKey));
}

export async function loadPlacedSpaceItems(deps: Pick<Deps, "db">, spaceId: string) {
  const rows = await placedSpaceItems(deps)
    .where(
      and(eq(spaceItems.spaceId, spaceId), isNull(spaceItems.storedAt), isNotNull(spaceItems.ledgerEntryId)),
    )
    .orderBy(asc(spaceItems.createdAt), asc(spaceItems.id));
  return rows.map(({ spaceItem, fn }) => toSpaceItemDto(spaceItem, fn));
}

export async function loadPlacedPurchasedItem(
  deps: Pick<Deps, "db">,
  spaceId: string,
  spaceItemId: string,
  purchaseId: string,
) {
  const [row] = await placedSpaceItems(deps).where(
    and(
      eq(spaceItems.spaceId, spaceId),
      eq(spaceItems.id, spaceItemId),
      eq(spaceItems.ledgerEntryId, purchaseId),
      isNull(spaceItems.storedAt),
    ),
  );
  return row && toSpaceItemDto(row.spaceItem, row.fn);
}
