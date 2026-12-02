import { TILE_PX, type ZOOM_LEVELS } from "@xom/protocol/enums";

export const NEAR_ZOOM = 1;
export const SMALL_SCREEN_ZOOM = 0.75;
export const SMALL_SCREEN_MAX_WIDTH = 480;

export function defaultZoom(widthPx: number): number {
  return widthPx < SMALL_SCREEN_MAX_WIDTH ? SMALL_SCREEN_ZOOM : NEAR_ZOOM;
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
