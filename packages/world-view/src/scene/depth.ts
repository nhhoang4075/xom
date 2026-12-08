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

export function floorDepth(elevation: number): number {
  return elevation > 0 ? DEPTH.sortedBase + elevation * ELEVATION_DEPTH_STEP : DEPTH.shadows;
}

export function itemDepth(
  item: Pick<RenderItem, "group" | "x" | "sortY" | "wallSortY" | "layer" | "elevation">,
): number {
  const elevation = item.elevation ?? 0;
  switch (item.group) {
    case "floor-decor":
      return elevation > 0 ? floorDepth(elevation) : DEPTH.floorDecor;
    case "wall-decor":
      return worldDepth(item.x, item.wallSortY ?? item.sortY, item.layer, elevation) + WALL_DECOR_LIFT;
    case "sorted":
      return worldDepth(item.x, item.sortY, item.layer, elevation);
  }
}
