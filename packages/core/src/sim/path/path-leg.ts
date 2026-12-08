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

const STAIRS_REACH_PX = 24;

export function nearStairs(
  stairs: StandContext["map"]["stairs"],
  x0: number,
  y0: number,
  x1: number,
  y1: number,
): boolean {
  const left = Math.min(x0, x1) - STAIRS_REACH_PX;
  const right = Math.max(x0, x1) + STAIRS_REACH_PX;
  const top = Math.min(y0, y1) - STAIRS_REACH_PX;
  const bottom = Math.max(y0, y1) + STAIRS_REACH_PX;
  for (const s of stairs)
    if (left < s.rect.x + s.rect.w && right > s.rect.x && top < s.rect.y + s.rect.h && bottom > s.rect.y)
      return true;
  return false;
}

function lineEnd(ctx: StandContext, from: PathPoint, to: PathPoint, elevation: number): number | null {
  const length = Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y));
  const samples = Math.ceil(length / SAMPLE_PX);
  const flat = !nearStairs(ctx.map.stairs, from.x, from.y, to.x, to.y);
  let px = from.x;
  let py = from.y;
  let level = elevation;
  for (let i = 1; i <= samples; i++) {
    const k = i / samples;
    const x = from.x + (to.x - from.x) * k;
    const y = from.y + (to.y - from.y) * k;
    if (!flat) level = elevationTo(ctx.map, { x: px, y: py, elevation: level }, { x, y });
    if (canStand(ctx, x, y, level) !== true) return null;
    px = x;
    py = y;
  }
  return level;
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
