import { DIRS } from "@xom/protocol";
import { frameIndex } from "#src/look/sheet-layout.ts";

export type Direction = (typeof DIRS)[number];

export interface AnimationSpec {
  frames: number;
  fps: number;
  loop: boolean;
  firstRow: number;
  directions: readonly Direction[];
}

export const ANIMATIONS = {
  idle: { frames: 4, fps: 4, loop: true, firstRow: 0, directions: DIRS },
  walk: { frames: 6, fps: 10, loop: true, firstRow: 4, directions: DIRS },
  sit: { frames: 2, fps: 2, loop: true, firstRow: 8, directions: DIRS },
  wave: { frames: 4, fps: 8, loop: false, firstRow: 12, directions: ["down"] },
} as const satisfies Record<string, AnimationSpec>;

export type AnimationName = keyof typeof ANIMATIONS;

export interface AnimationRef {
  name: AnimationName;
  direction: Direction;
}

export const MIRRORED_ROWS: readonly (readonly [source: number, target: number])[] = (
  ["idle", "walk", "sit"] as const
).map((name) => [animationRow(name, "left"), animationRow(name, "right")] as const);

export function animationRow(name: AnimationName, direction: Direction): number {
  const spec: AnimationSpec = ANIMATIONS[name];
  const offset = spec.directions.indexOf(direction);
  if (offset < 0) throw new Error(`animation ${name} has no ${direction} row`);
  return spec.firstRow + offset;
}

export function animationFrames(name: AnimationName, direction: Direction): number[] {
  const row = animationRow(name, direction);
  return Array.from({ length: ANIMATIONS[name].frames }, (_, column) => frameIndex(row, column));
}

export function animationKey(lookKey: string, name: AnimationName, direction: Direction): string {
  return `${lookKey}:${name}-${direction}`;
}

export const ANIMATION_REFS: readonly AnimationRef[] = (Object.keys(ANIMATIONS) as AnimationName[]).flatMap(
  (name) => ANIMATIONS[name].directions.map((direction) => ({ name, direction })),
);
