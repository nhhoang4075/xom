import type { ZoomLevel } from "#src/camera/zoom.ts";
import { ANIMATIONS, animationKey, animationRow, type Direction } from "#src/look/animations.ts";
import { frameIndex } from "#src/look/sheet-layout.ts";

export const MID_WALK_COLUMNS = [0, 3] as const;
export const MID_WALK_FPS = (ANIMATIONS.walk.fps * MID_WALK_COLUMNS.length) / ANIMATIONS.walk.frames;

export const reducedWalkKey = (lookKey: string, direction: Direction): string =>
  `${lookKey}:walk-mid-${direction}`;

export function reducedWalkFrames(direction: Direction): number[] {
  const row = animationRow("walk", direction);
  return MID_WALK_COLUMNS.map((column) => frameIndex(row, column));
}

export function avatarAnimationKey(
  lookKey: string,
  level: ZoomLevel,
  walking: boolean,
  direction: Direction,
): string {
  if (!walking) return animationKey(lookKey, "idle", direction);
  return level === "mid" ? reducedWalkKey(lookKey, direction) : animationKey(lookKey, "walk", direction);
}
