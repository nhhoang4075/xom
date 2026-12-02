export const HOVER_RADIUS_PX = 16;

export interface HoverTarget {
  id: number;
  x: number;
  y: number;
}

export interface WorldPointer {
  x: number;
  y: number;
}

export function hoveredTarget(
  pointer: WorldPointer | null,
  targets: readonly HoverTarget[],
  zoom: number,
): number | null {
  if (!pointer) return null;
  const reach = HOVER_RADIUS_PX / zoom;
  let best: number | null = null;
  let bestDistance = reach;
  for (const target of targets) {
    const distance = Math.hypot(target.x - pointer.x, target.y - pointer.y);
    if (distance <= bestDistance) {
      best = target.id;
      bestDistance = distance;
    }
  }
  return best;
}
