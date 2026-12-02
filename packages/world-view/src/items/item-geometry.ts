import { TILE_PX } from "@xom/protocol/enums";
import type { ItemFootprint } from "#src/maps/render-map.ts";

export interface WorldPoint {
  x: number;
  y: number;
}

export function footprintBottomY(footprint: ItemFootprint): number {
  return (footprint.ty + 1) * TILE_PX;
}

export function sortLineY(anchorY: number, sortYUp: number): number {
  return anchorY - sortYUp;
}

export function topLeftOfAnchor(anchor: WorldPoint, frameHeightPx: number): WorldPoint {
  return { x: anchor.x, y: anchor.y - frameHeightPx };
}

export function anchorOfFootprint(footprint: ItemFootprint): WorldPoint {
  return { x: footprint.tx * TILE_PX, y: footprintBottomY(footprint) };
}

export interface WorldBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function boxesOverlap(a: WorldBox, b: WorldBox): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}
