import type { Size } from "#src/camera/zoom-presets.ts";

export interface BoundsRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function cameraBounds(mapPx: Size, padPx: number, zoom: number, viewport: Size): BoundsRect {
  const width = Math.max(mapPx.width + 2 * padPx, viewport.width / zoom);
  const height = Math.max(mapPx.height + 2 * padPx, viewport.height / zoom);
  return { x: (mapPx.width - width) / 2, y: (mapPx.height - height) / 2, width, height };
}
