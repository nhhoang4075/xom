import { TILE_PX, type ZOOM_LEVELS } from "@xom/protocol/enums";

export const NEAR_ZOOM = 1;

export function defaultZoom(): number {
  return NEAR_ZOOM;
}

export function indicatorScale(zoom: number): number {
  return 1 / zoom;
}

export type ZoomLevel = (typeof ZOOM_LEVELS)[number];

export const NEAR_MIN_PX_PER_TILE = 24;
export const MID_MIN_PX_PER_TILE = 16;

export function zoomLevel(zoom: number): ZoomLevel {
  const pxPerTile = zoom * TILE_PX;
  if (pxPerTile >= NEAR_MIN_PX_PER_TILE) return "near";
  return pxPerTile >= MID_MIN_PX_PER_TILE ? "mid" : "far";
}
