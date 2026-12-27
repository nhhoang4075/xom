import type { ZoomLevel } from "#src/camera/zoom.ts";
import type { SignPoint, SignPoints } from "#src/zone/event-sign.ts";

export const LOCK_INDICATOR_OFFSET_PX = 12;

export function lockIndicatorPoints(
  locked: boolean,
  level: ZoomLevel,
  points: SignPoints,
): readonly SignPoint[] {
  if (!locked) return [];
  const candidates = level === "near" ? [points.door, points.label] : [points.label];
  return candidates.filter(
    (point, index) => candidates.findIndex((candidate) => samePoint(candidate, point)) === index,
  );
}

function samePoint(left: SignPoint, right: SignPoint): boolean {
  return left.x === right.x && left.y === right.y;
}
