import { canStand, elevationTo, type StandContext } from "#src/sim/movement.ts";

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

function lineEnd(ctx: StandContext, from: PathPoint, to: PathPoint, elevation: number): number | null {
  const length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  const samples = Math.ceil(length / SAMPLE_PX);
  let at = { x: from.x, y: from.y, elevation };
  for (let i = 1; i <= samples; i++) {
    const k = i / samples;
    const x = from.x + (to.x - from.x) * k;
    const y = from.y + (to.y - from.y) * k;
    const next = elevationTo(ctx.map, at, { x, y });
    if (canStand(ctx, x, y, next) !== true) return null;
    at = { x, y, elevation: next };
  }
  return at.elevation;
}

export function legElevation(
  ctx: StandContext,
  from: PathPoint,
  to: PathPoint,
  elevation: number,
): number | null {
  const corner = legCorner(from, to);
  const mid = lineEnd(ctx, from, corner, elevation);
  return mid === null ? null : lineEnd(ctx, corner, to, mid);
}

export function legClear(ctx: StandContext, from: PathPoint, to: PathPoint, elevation = 0): boolean {
  return legElevation(ctx, from, to, elevation) !== null;
}
