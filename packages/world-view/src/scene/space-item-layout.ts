import { getFurniture } from "@xom/core/catalog/items";
import { floorSortLift, wallItemHeight } from "@xom/core/rules/item-placement";
import { TILE_PX } from "@xom/protocol/enums";
import { DEPTH, WALL_DECOR_LIFT, worldDepth } from "#src/scene/depth.ts";

export interface SpaceItemLayout {
  x: number;
  y: number;
  originY: number;
  depth: number;
}

const FLAT_ITEMS: ReadonlySet<string> = new Set(["rug"]);

export function spaceItemLayout(itemKey: string, tx: number, ty: number): SpaceItemLayout | null {
  const item = getFurniture(itemKey);
  if (!item) return null;
  const { w, h } = item.footprint;
  const x = tx * TILE_PX + (w * TILE_PX) / 2;
  const bottom = (ty + 1) * TILE_PX;
  if (FLAT_ITEMS.has(itemKey))
    return { x, y: bottom - (h * TILE_PX) / 2, originY: 0.5, depth: DEPTH.floorDecor };
  const wallHeight = item.placement === "wall" ? wallItemHeight(itemKey) : undefined;
  if (wallHeight !== undefined) {
    const floor = ty * TILE_PX;
    return {
      x,
      y: floor - (wallHeight * TILE_PX) / 2,
      originY: 0.5,
      depth: worldDepth(x, floor, 1) + WALL_DECOR_LIFT,
    };
  }
  return { x, y: bottom, originY: 1, depth: worldDepth(x, bottom - floorSortLift(itemKey)) };
}
