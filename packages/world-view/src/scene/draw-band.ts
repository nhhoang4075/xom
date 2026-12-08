import type { SimMap } from "@xom/core/sim";

export type DrawBand = (x: number, y: number, elevation: number) => number;

export function drawBandOf(map: Pick<SimMap, "onSurface" | "overlapsObstacle">): DrawBand {
  return (x, y, elevation) => {
    if (elevation <= 0) return 0;
    const point = { left: x - 0.5, right: x + 0.5, top: y - 0.5, bottom: y + 0.5 };
    return map.onSurface(point, elevation) && !map.overlapsObstacle(point, undefined, 0) ? elevation : 0;
  };
}
