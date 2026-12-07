export const ZOOM_PRESETS = [2, 1.5, 1, 0.75, 0.625, 0.5] as const;

export const MIN_ZOOM = 0.5;

export const FIT_DUPLICATE_RATIO = 0.01;

export interface Size {
  width: number;
  height: number;
}

export interface ZoomStop {
  zoom: number;
  fit: boolean;
}

export type ZoomDirection = "in" | "out";

export function fitZoom(viewport: Size, mapPx: Size): number {
  return Math.min(viewport.width / mapPx.width, viewport.height / mapPx.height);
}

export function zoomStops(fit: number): ZoomStop[] {
  const fixed: ZoomStop[] = ZOOM_PRESETS.map((zoom) => ({ zoom, fit: false }));
  const usable = Number.isFinite(fit) && fit >= MIN_ZOOM;
  const duplicate = fixed.some((stop) => Math.abs(stop.zoom - fit) <= stop.zoom * FIT_DUPLICATE_RATIO);
  if (!usable || duplicate) return fixed;
  return [...fixed, { zoom: fit, fit: true }].sort((a, b) => b.zoom - a.zoom);
}

export function nearestStop(stops: readonly ZoomStop[], zoom: number): number {
  let best = 0;
  stops.forEach((stop, i) => {
    if (Math.abs(stop.zoom - zoom) < Math.abs((stops[best] as ZoomStop).zoom - zoom)) best = i;
  });
  return best;
}

export function stepStop(stops: readonly ZoomStop[], zoom: number, direction: ZoomDirection): ZoomStop {
  const at = nearestStop(stops, zoom);
  const next = Math.min(stops.length - 1, Math.max(0, at + (direction === "in" ? -1 : 1)));
  return stops[next] as ZoomStop;
}
