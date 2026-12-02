import { TILE_PX } from "@xom/protocol/enums";
import type { WorldBox } from "#src/items/item-geometry.ts";
import { EMPTY_TILE, type TileGrid } from "#src/maps/render-map.ts";

export const OCCLUSION_ALPHA = 0.35;
export const OCCLUSION_TINT = 0xc7d4ff;
export const MAX_OCCLUDED_AVATARS = 3;
export const BODY_HALF_WIDTH = 12;
export const BODY_HEIGHT = 56;

export interface FootPoint {
  x: number;
  y: number;
}

export function bodyBox(foot: FootPoint): WorldBox {
  return {
    left: foot.x - BODY_HALF_WIDTH,
    right: foot.x + BODY_HALF_WIDTH,
    top: foot.y - BODY_HEIGHT,
    bottom: foot.y,
  };
}

export function overlapsOver(box: WorldBox, over: TileGrid | undefined, pad: number): boolean {
  if (!over) return false;
  const firstColumn = Math.floor(box.left / TILE_PX);
  const lastColumn = Math.ceil(box.right / TILE_PX) - 1;
  const firstRow = Math.floor(box.top / TILE_PX);
  const lastRow = Math.ceil(box.bottom / TILE_PX) - 1;
  for (let ty = firstRow; ty <= lastRow; ty++)
    for (let tx = firstColumn; tx <= lastColumn; tx++) {
      const tile = over.rows[ty + pad]?.[tx + pad];
      if (tile !== undefined && tile !== EMPTY_TILE) return true;
    }
  return false;
}

export function occludedAvatars<T extends FootPoint>(
  candidates: readonly T[],
  over: TileGrid | undefined,
  pad: number,
): T[] {
  return candidates.slice(0, MAX_OCCLUDED_AVATARS).filter((c) => overlapsOver(bodyBox(c), over, pad));
}
