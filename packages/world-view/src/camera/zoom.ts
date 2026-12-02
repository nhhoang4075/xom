/** Camera zoom rules (spec/12 §3.1). Pure: no Phaser import. */

/** Default zoom of level `near`: 32 px per tile on screen. */
export const NEAR_ZOOM = 1;
/** Default zoom on narrow screens. */
export const SMALL_SCREEN_ZOOM = 0.75;
/** Screens narrower than this (CSS px) use {@link SMALL_SCREEN_ZOOM}. */
export const SMALL_SCREEN_MAX_WIDTH = 480;

/** Default camera zoom for a view `widthPx` CSS px wide: 1, or 0.75 under 480 px. */
export function defaultZoom(widthPx: number): number {
  return widthPx < SMALL_SCREEN_MAX_WIDTH ? SMALL_SCREEN_ZOOM : NEAR_ZOOM;
}

/** Scale that keeps a map indicator (name, label, bubble) the same size on screen at camera zoom `zoom` (spec/12 §6). */
export function indicatorScale(zoom: number): number {
  return 1 / zoom;
}
