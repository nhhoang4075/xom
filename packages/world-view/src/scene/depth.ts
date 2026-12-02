import type { RenderItem } from "#src/maps/render-map.ts";

export const DEPTH = {
  floor: 0,
  floorDecor: 1,
  shadows: 2,
  walls: 3,
  wallDecor: 4,
  sortedBase: 1000,
  collisionDebug: 150000,
  indicators: 200000,
} as const;

export const LAYER_DEPTH_STEP = 0.1;

export type IndicatorKind = "name" | "bubble";

const INDICATOR_OFFSET: Record<IndicatorKind, number> = { name: 0, bubble: 2 };

export function indicatorDepth(kind: IndicatorKind, isSelf: boolean): number {
  return DEPTH.indicators + INDICATOR_OFFSET[kind] + (isSelf ? 1 : 0);
}

export function worldDepth(x: number, y: number, layer = 0): number {
  return DEPTH.sortedBase + y + x / 100000 + layer * LAYER_DEPTH_STEP;
}

export function itemDepth(item: Pick<RenderItem, "group" | "x" | "sortY" | "layer">): number {
  switch (item.group) {
    case "floor-decor":
      return DEPTH.floorDecor;
    case "wall-decor":
      return DEPTH.wallDecor;
    case "sorted":
      return worldDepth(item.x, item.sortY, item.layer);
  }
}
