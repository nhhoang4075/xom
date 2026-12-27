import { type FurnitureItem, getFurniture } from "@xom/core/catalog/items";
import {
  checkItemPlacement,
  type ItemPlacementPosition,
  itemFootprint,
  type PlacementFailure,
  placementColliders,
  purchasedItemShapes,
  shapesAtTile,
  templateItemPlacement,
} from "@xom/core/rules/item-placement";
import { type SimMap, TILE_PX, type TileRect } from "@xom/core/sim";
import type { SpaceItem } from "@xom/protocol";
import type { MapPoint } from "#src/lib/world/map-ping.ts";

const WALL_REACH_TILES = 3;

export function targetTile(
  item: Pick<FurnitureItem, "footprint" | "placement">,
  point: MapPoint,
  templateKey: string,
): { tx: number; ty: number } {
  const tx = Math.max(0, Math.floor(point.x / TILE_PX - (item.footprint.w - 1) / 2));
  const ty = Math.max(0, Math.floor(point.y / TILE_PX));
  if (item.placement !== "wall") return { tx, ty };
  const wallFaces = templateItemPlacement(templateKey)?.wallFaces ?? [];
  for (let below = ty; below <= ty + WALL_REACH_TILES; below++)
    if (wallFaces[below - 1]?.[tx] === "#") return { tx, ty: below };
  return { tx, ty };
}

export type PlacingProblem = PlacementFailure | "unavailable";

export function placingProblem(input: {
  map: SimMap;
  templateKey: string;
  item: FurnitureItem;
  position: ItemPlacementPosition;
  spaceItems: readonly SpaceItem[];
}): PlacingProblem | null {
  const { map, templateKey, item, position, spaceItems } = input;
  const geometry = templateItemPlacement(templateKey);
  const colliders = placementColliders(item);
  if (!geometry || !colliders) return "unavailable";
  const existingItems: TileRect[] = spaceItems.flatMap(({ itemKey, tx, ty, stored }) => {
    const definition = getFurniture(itemKey);
    return definition && !stored && tx !== null && ty !== null ? [itemFootprint(definition, { tx, ty })] : [];
  });
  const result = checkItemPlacement({
    map,
    geometry,
    item,
    position,
    existingItems,
    existingColliders: spaceItems.flatMap(purchasedItemShapes),
    colliders: shapesAtTile(colliders, position),
  });
  return result.ok ? null : result.reason;
}

export interface GhostBox {
  left: number;
  top: number;
  width: number;
  height: number;
  scale: number;
}

export function footprintOnScreen(
  footprint: TileRect,
  view: MapPoint & { width: number; height: number },
  viewport: { width: number; height: number },
): GhostBox | null {
  if (view.width <= 0 || viewport.width <= 0) return null;
  const scale = viewport.width / view.width;
  return {
    left: (footprint.tx * TILE_PX - view.x) * scale,
    top: (footprint.ty * TILE_PX - view.y) * scale,
    width: footprint.tw * TILE_PX * scale,
    height: footprint.th * TILE_PX * scale,
    scale,
  };
}
