export const ZOOM_PRESETS = [2, 1, 0.5, 0.25] as const;

export const MIN_ZOOM = 0.25;

export interface Size {
  width: number;
  height: number;
}

export interface ZoomStop {
  zoom: number;
}

export type ZoomDirection = "in" | "out";

export const ZOOM_STOPS: readonly ZoomStop[] = ZOOM_PRESETS.map((zoom) => ({ zoom }));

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
