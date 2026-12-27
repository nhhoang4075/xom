import type { ZoomLevel } from "#src/camera/zoom.ts";
import type { SignPoint, SignPoints } from "#src/zone/event-sign.ts";

export const LOCK_INDICATOR_OFFSET_PX = 12;

export function lockIndicatorPoints(
  locked: boolean,
  _level: ZoomLevel,
  points: SignPoints,
): readonly SignPoint[] {
  return locked ? [points.label] : [];
}
