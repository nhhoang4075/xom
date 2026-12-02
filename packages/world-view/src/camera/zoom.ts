export const NEAR_ZOOM = 1;
export const SMALL_SCREEN_ZOOM = 0.75;
export const SMALL_SCREEN_MAX_WIDTH = 480;

export function defaultZoom(widthPx: number): number {
  return widthPx < SMALL_SCREEN_MAX_WIDTH ? SMALL_SCREEN_ZOOM : NEAR_ZOOM;
}

export function indicatorScale(zoom: number): number {
  return 1 / zoom;
}
