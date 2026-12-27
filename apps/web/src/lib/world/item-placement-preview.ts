import { getFurniture } from "@xom/core/catalog/items";
import {
  checkItemPlacement,
  itemFootprint,
  type PlacementFailure,
  placedItemColliders,
  placementColliders,
  templateItemPlacement,
  wallItemHeight,
} from "@xom/core/rules/item-placement";
import { TILE_PX } from "@xom/core/sim/map";
import { placeShapes } from "@xom/core/sim/shapes";
import type { WorldModel } from "#src/lib/world/model.ts";

const WALL_BAND_TILES = 2;

export interface PlacementPreview {
  itemKey: string;
  tx: number;
  ty: number;
  valid: boolean;
  blockedBy: PlacementFailure | null;
}

export function placementPreviewAt(
  model: WorldModel,
  templateKey: string,
  itemKey: string,
  point: { x: number; y: number },
): PlacementPreview | null {
  const item = getFurniture(itemKey);
  const geometry = templateItemPlacement(templateKey);
  const shapes = item && placementColliders(item);
  const map = model.simMap;
  if (!item || !geometry || !shapes || !map) return null;
  const { w, h } = item.footprint;
  const tx = Math.floor(point.x / TILE_PX) - Math.floor((w - 1) / 2);
  const row = Math.floor(point.y / TILE_PX);
  const wallHeight = item.placement === "wall" ? wallItemHeight(item.itemKey) : undefined;
  const ty =
    wallHeight === undefined
      ? row + Math.floor(h / 2)
      : (Array.from({ length: WALL_BAND_TILES + 1 }, (_, i) => row + i).find(
          (candidate) => geometry.wallFaces[candidate - 1]?.[tx] === "#",
        ) ?? row);
  const placed = [...model.placedPurchases.values()].filter(
    (other) => other.spaceItemId !== model.liftedItemId,
  );
  if (model.coffeeRadio) placed.push(model.coffeeRadio);
  const existingItems = placed.flatMap((other) => {
    const definition = getFurniture(other.itemKey);
    if (!definition || other.tx === null || other.ty === null) return [];
    return [itemFootprint(definition, { tx: other.tx, ty: other.ty })];
  });
  const result = checkItemPlacement({
    map,
    geometry,
    item,
    position: { tx, ty, dir: "down" },
    existingItems,
    existingColliders: placed.flatMap(placedItemColliders),
    colliders: placeShapes(shapes, { x: tx * TILE_PX, y: (ty + 1) * TILE_PX }),
  });
  return { itemKey, tx, ty, valid: result.ok, blockedBy: result.ok ? null : result.reason };
}
