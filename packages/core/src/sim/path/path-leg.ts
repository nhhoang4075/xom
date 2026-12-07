import { canStand, type StandContext } from "#src/sim/movement.ts";

export interface PathPoint {
  x: number;
  y: number;
}

const SAMPLE_PX = 2;

export function legCorner(from: PathPoint, to: PathPoint): PathPoint {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const diagonal = Math.min(Math.abs(dx), Math.abs(dy));
  return { x: from.x + Math.sign(dx) * diagonal, y: from.y + Math.sign(dy) * diagonal };
}

function lineClear(ctx: StandContext, from: PathPoint, to: PathPoint): boolean {
  const length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  const samples = Math.ceil(length / SAMPLE_PX);
  for (let i = 1; i <= samples; i++) {
    const k = i / samples;
    if (canStand(ctx, from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k) !== true) return false;
  }
  return true;
}

export function legClear(ctx: StandContext, from: PathPoint, to: PathPoint): boolean {
  const corner = legCorner(from, to);
  return lineClear(ctx, from, corner) && lineClear(ctx, corner, to);
}
