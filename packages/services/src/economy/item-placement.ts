import { type FurnitureItem, getFurniture } from "@xom/core/catalog/items";
import {
  checkItemPlacement,
  type ItemPlacementPosition,
  isEditableItem,
  itemFootprint,
  placementColliders,
  templateItemPlacement,
} from "@xom/core/rules/item-placement";
import { createMap, TILE_PX, templateMap } from "@xom/core/sim";
import { placeShapes } from "@xom/core/sim/shapes";
import { type DbOrTx, schema } from "@xom/db";
import { and, eq, isNull, ne } from "drizzle-orm";
import { AppError } from "#src/shared/errors.ts";

const { spaces, spaceAreas, spaceItems, zones } = schema;

export async function validateItemPlacement(
  { db }: { db: DbOrTx },
  {
    spaceId,
    item,
    placement,
    excludeSpaceItemId,
  }: { spaceId: string; item: FurnitureItem; placement: ItemPlacementPosition; excludeSpaceItemId?: string },
): Promise<string | null> {
  const [space] = await db
    .select({ templateKey: spaces.templateKey })
    .from(spaces)
    .where(eq(spaces.id, spaceId));
  if (!space) throw new AppError("not_found", "Space not found.");
  const geometry = templateItemPlacement(space.templateKey);
  const shapes = placementColliders(item);
  if (!shapes) {
    throw new AppError("validation_failed", "This item cannot be placed yet. Buy it without a position.");
  }
  if (!geometry) throw new AppError("unavailable", "Placement geometry is unavailable.");

  const zoneRows = await db
    .select({ id: zones.id, zoneKey: zones.zoneKey })
    .from(zones)
    .where(eq(zones.spaceId, spaceId));
  const appliedAreas = await db
    .select({ key: spaceAreas.areaKey })
    .from(spaceAreas)
    .where(eq(spaceAreas.spaceId, spaceId));
  const placedItems = await db
    .select({
      itemKey: spaceItems.itemKey,
      tx: spaceItems.tx,
      ty: spaceItems.ty,
      builtin: spaceItems.builtin,
    })
    .from(spaceItems)
    .where(
      and(
        eq(spaceItems.spaceId, spaceId),
        isNull(spaceItems.storedAt),
        ...(excludeSpaceItemId ? [ne(spaceItems.id, excludeSpaceItemId)] : []),
      ),
    );

  const base = templateMap(space.templateKey);
  const zoneIds = new Map(zoneRows.map(({ id, zoneKey }) => [zoneKey, id]));
  const areaKeys = new Set(appliedAreas.map(({ key }) => key));
  const map = createMap({
    ...base,
    areas: base.areas.map((area) => ({ ...area, unlocked: areaKeys.has(area.areaKey) })),
    zones: base.zones.flatMap((zone) => {
      const zoneId = zoneIds.get(zone.mapKey);
      return zoneId === undefined ? [] : [{ ...zone, zoneId }];
    }),
  });

  const existingItems = [];
  const existingColliders = [];
  for (const placed of placedItems) {
    const definition = getFurniture(placed.itemKey);
    if (!definition || placed.tx === null || placed.ty === null)
      throw new AppError("unavailable", "Existing placement geometry is unavailable.");
    const at = { tx: placed.tx, ty: placed.ty };
    existingItems.push(itemFootprint(definition, at));
    if (isEditableItem(placed)) {
      const colliders = placementColliders(definition);
      if (!colliders)
        throw new AppError("unavailable", "Existing placement collision shapes are unavailable.");
      existingColliders.push(...placeShapes(colliders, { x: at.tx * TILE_PX, y: (at.ty + 1) * TILE_PX }));
    }
  }

  const result = checkItemPlacement({
    map,
    geometry,
    item,
    position: placement,
    existingItems,
    existingColliders,
    colliders: placeShapes(shapes, { x: placement.tx * TILE_PX, y: (placement.ty + 1) * TILE_PX }),
  });
  if (!result.ok)
    throw new AppError("validation_failed", "The item cannot be placed at this position.", {
      reason: result.reason,
    });
  return result.zoneId;
}
