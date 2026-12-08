import { TILE_PX } from "@xom/protocol/enums";
import type { RenderItem } from "#src/maps/render-map.ts";

export const DEPTH = {
  floor: 0,
  floorDecor: 1,
  shadows: 2,
  sortedBase: 1000,
  over: 100000,
  occludedAvatar: 100001,
  collisionDebug: 150000,
  indicators: 200000,
} as const;

export const LAYER_DEPTH_STEP = 0.1;
export const WALL_DECOR_LIFT = 0.5;
export const WALL_TIE_BUMP = 0.05;
export const ELEVATION_DEPTH_STEP = 10000;
export const FLOOR_MARK_LIFT = 2;

export type IndicatorKind = "name" | "bubble";

const INDICATOR_OFFSET: Record<IndicatorKind, number> = { name: 0, bubble: 2 };

export function indicatorDepth(kind: IndicatorKind, isSelf: boolean): number {
  return DEPTH.indicators + INDICATOR_OFFSET[kind] + (isSelf ? 1 : 0);
}

export function worldDepth(x: number, y: number, layer = 0, elevation = 0): number {
  return DEPTH.sortedBase + elevation * ELEVATION_DEPTH_STEP + y + x / 100000 + layer * LAYER_DEPTH_STEP;
}

export function wallTileDepth(tx: number, sortY: number): number {
  return worldDepth(tx * TILE_PX, sortY) + WALL_TIE_BUMP;
}

export function floorDepth(y: number, elevation: number, band = 0): number {
  if (elevation <= 0) return DEPTH.shadows;
  return worldDepth(0, Math.floor(y / TILE_PX) * TILE_PX + FLOOR_MARK_LIFT, 0, band);
}

export function itemDepth(
  item: Pick<RenderItem, "group" | "x" | "sortY" | "wallSortY" | "layer" | "elevation">,
  band = 0,
): number {
  switch (item.group) {
    case "floor-decor":
      return item.elevation ? floorDepth(item.sortY - 1, item.elevation, band) : DEPTH.floorDecor;
    case "wall-decor":
      return worldDepth(item.x, item.wallSortY ?? item.sortY, item.layer, band) + WALL_DECOR_LIFT;
    case "sorted":
      return worldDepth(item.x, item.sortY, item.layer, band);
  }
}
