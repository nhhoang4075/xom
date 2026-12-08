import { GROUND_ELEVATION, joins, pointOnStairs } from "#src/sim/elevation.ts";
import { canStand, elevationTo, STEP_PX, zoneAtFoot } from "#src/sim/movement.ts";
import { NodeQueue } from "./node-queue.ts";
import type { PathContext } from "./path-context.ts";
import { legCorner, legElevation, nearStairs, type PathPoint } from "./path-leg.ts";

export const PATH_NODE_PX = 8;

const HALF_PX = PATH_NODE_PX / 2;
const SEED_REACH = 2;
const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

const octile = (dx: number, dy: number) => {
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  return Math.max(ax, ay) + (Math.SQRT2 - 1) * Math.min(ax, ay);
};

export interface WalkPlan {
  waypoints: PathPoint[];
  refused: boolean;
}

export function planWalk(ctx: PathContext, start: PathPoint, target: PathPoint): WalkPlan | null {
  const goal = {
    x: Math.min(Math.max(target.x, 0), ctx.widthPx),
    y: Math.min(Math.max(target.y, 0), ctx.heightPx),
  };
  const zoneId = zoneAtFoot(ctx.map, goal.x, goal.y);
  if (zoneId && zoneId !== ctx.currentZoneId && !ctx.entry(zoneId).allow && ctx.admitting) {
    const through = search(ctx.admitting(zoneId), start, goal);
    const waypoints = through && cutInside(ctx, start, through, zoneId);
    if (waypoints) return { waypoints, refused: true };
  }
  const waypoints = search(ctx, start, goal);
  return waypoints && { waypoints, refused: false };
}

export function findPath(ctx: PathContext, start: PathPoint, target: PathPoint): PathPoint[] | null {
  return planWalk(ctx, start, target)?.waypoints ?? null;
}

function cutInside(
  ctx: PathContext,
  start: PathPoint,
  path: readonly PathPoint[],
  zoneId: string,
): PathPoint[] | null {
  let from = start;
  let depth = 0;
  let deepest: { index: number; point: PathPoint } | null = null;
  for (const [index, to] of path.entries()) {
    const corner = legCorner(from, to);
    for (const [a, b] of [
      [from, corner],
      [corner, to],
    ] as const) {
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      for (let along = 1; along <= length; along++) {
        const point = { x: a.x + ((b.x - a.x) * along) / length, y: a.y + ((b.y - a.y) * along) / length };
        if (zoneAtFoot(ctx.map, point.x, point.y) !== zoneId) continue;
        deepest = { index, point };
        if (++depth >= STEP_PX) return [...path.slice(0, index), point];
      }
    }
    from = to;
  }
  return deepest && [...path.slice(0, deepest.index), deepest.point];
}

interface LevelPoint extends PathPoint {
  elevation: number;
}

function search(ctx: PathContext, start: PathPoint, goal: PathPoint): PathPoint[] | null {
  const startLevel = ctx.elevation ?? GROUND_ELEVATION;
  const goalLevel = ctx.topElevationAt?.(goal.x, goal.y) ?? GROUND_ELEVATION;
  const reached = (e: number) =>
    e === goalLevel || ctx.map.stairs.some((s) => joins(s, e) && pointOnStairs(s, goal.x, goal.y));
  const levels = [...new Set([GROUND_ELEVATION, ...(ctx.elevations ?? []), startLevel])];
  const levelIndex = new Map(levels.map((e, k) => [e, k]));
  const goalFreeAt = new Map<number, boolean>();
  const goalFree = (e: number) => {
    let ok = goalFreeAt.get(e);
    if (ok === undefined) {
      ok = reached(e) && canStand(ctx, goal.x, goal.y, e) === true;
      goalFreeAt.set(e, ok);
    }
    return ok;
  };
  const flat = ctx.map.stairs.length === 0;
  const goalReachable = levels.some(goalFree);
  const arrive = (from: PathPoint, e: number): number | null => {
    if (!goalReachable || (flat && !goalFree(e))) return null;
    const end = legElevation(ctx, from, goal, e);
    return end !== null && goalFree(end) ? end : null;
  };
  if (arrive(start, startLevel) !== null) return [goal];

  const cols = Math.floor(ctx.widthPx / PATH_NODE_PX) + 1;
  const rows = Math.floor(ctx.heightPx / PATH_NODE_PX) + 1;
  const plane = cols * rows;
  const halfCols = cols * 2;
  const halfPlane = halfCols * rows * 2;
  const standable = new Uint8Array(halfPlane * levels.length);
  const free = (hx: number, hy: number, e: number) => {
    const k = levelIndex.get(e);
    if (k === undefined) return false;
    const key = k * halfPlane + hy * halfCols + hx;
    if (standable[key] === 0) standable[key] = canStand(ctx, hx * HALF_PX, hy * HALF_PX, e) === true ? 1 : 2;
    return standable[key] === 1;
  };
  const nodeOf = (i: number, j: number, e: number) => (levelIndex.get(e) as number) * plane + j * cols + i;
  const crossing = (p: LevelPoint, di: number, dj: number, ni: number, nj: number) => {
    const mid = { x: p.x + (di * PATH_NODE_PX) / 2, y: p.y + (dj * PATH_NODE_PX) / 2 };
    const midLevel = elevationTo(ctx.map, p, mid);
    const to = { x: ni * PATH_NODE_PX, y: nj * PATH_NODE_PX };
    return { midLevel, nextLevel: elevationTo(ctx.map, { ...mid, elevation: midLevel }, to) };
  };
  const levelOf = (node: number) => levels[Math.floor(node / plane)] as number;
  const pointOf = (node: number): LevelPoint => {
    const cell = node % plane;
    return {
      x: (cell % cols) * PATH_NODE_PX,
      y: Math.floor(cell / cols) * PATH_NODE_PX,
      elevation: levelOf(node),
    };
  };

  const cost = new Float64Array(plane * levels.length).fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(plane * levels.length).fill(-1);
  const closed = new Uint8Array(plane * levels.length);
  const open = new NodeQueue();
  const relax = (node: number, g: number, from: number) => {
    if (g >= (cost[node] as number)) return;
    cost[node] = g;
    parent[node] = from;
    const p = pointOf(node);
    open.push(node, g + octile(goal.x - p.x, goal.y - p.y));
  };

  const si = Math.round(start.x / PATH_NODE_PX);
  const sj = Math.round(start.y / PATH_NODE_PX);
  for (let j = sj - SEED_REACH; j <= sj + SEED_REACH; j++)
    for (let i = si - SEED_REACH; i <= si + SEED_REACH; i++) {
      if (i < 0 || j < 0 || i >= cols || j >= rows) continue;
      const p = { x: i * PATH_NODE_PX, y: j * PATH_NODE_PX };
      const e = legElevation(ctx, start, p, startLevel);
      if (e !== null && free(i * 2, j * 2, e))
        relax(nodeOf(i, j, e), octile(p.x - start.x, p.y - start.y), -1);
    }

  const first: LevelPoint = { x: start.x, y: start.y, elevation: startLevel };
  let nearest = -1;
  let nearestGap = Math.hypot(goal.x - start.x, goal.y - start.y) - 1;
  while (open.size > 0) {
    const node = open.pop() as number;
    if (closed[node]) continue;
    closed[node] = 1;
    const p = pointOf(node);
    const gap = Math.hypot(goal.x - p.x, goal.y - p.y);
    if (gap <= PATH_NODE_PX * SEED_REACH) {
      const end = arrive(p, p.elevation);
      if (end !== null)
        return smooth(ctx, [
          first,
          ...trail(parent, node, pointOf),
          { x: goal.x, y: goal.y, elevation: end },
        ]);
    }
    if (gap < nearestGap) {
      nearest = node;
      nearestGap = gap;
    }
    const cell = node % plane;
    const i = cell % cols;
    const j = Math.floor(cell / cols);
    for (const [di, dj] of NEIGHBOURS) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const crossed =
        flat || !nearStairs(ctx.map.stairs, p.x, p.y, ni * PATH_NODE_PX, nj * PATH_NODE_PX)
          ? null
          : crossing(p, di, dj, ni, nj);
      const midLevel = crossed?.midLevel ?? p.elevation;
      const nextLevel = crossed?.nextLevel ?? p.elevation;
      const next = nodeOf(ni, nj, nextLevel);
      if (closed[next] || !free(ni * 2, nj * 2, nextLevel) || !free(i * 2 + di, j * 2 + dj, midLevel))
        continue;
      relax(next, (cost[node] as number) + octile(di, dj) * PATH_NODE_PX, node);
    }
  }
  return nearest === -1 ? null : smooth(ctx, [first, ...trail(parent, nearest, pointOf)]);
}

function trail(parent: Int32Array, end: number, pointOf: (node: number) => LevelPoint): LevelPoint[] {
  const points: LevelPoint[] = [];
  for (let node = end; node !== -1; node = parent[node] as number) points.push(pointOf(node));
  return points.reverse();
}

function turns(points: readonly LevelPoint[]): LevelPoint[] {
  return points.filter((p, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    if (!before || !after) return true;
    return (p.x - before.x) * (after.y - p.y) !== (p.y - before.y) * (after.x - p.x);
  });
}

function smooth(ctx: PathContext, points: readonly LevelPoint[]): PathPoint[] {
  const corners = turns(points);
  const path: PathPoint[] = [];
  let from = 0;
  while (from < corners.length - 1) {
    const a = corners[from] as LevelPoint;
    let to = corners.length - 1;
    while (to > from + 1) {
      const b = corners[to] as LevelPoint;
      if (legElevation(ctx, a, b, a.elevation) === b.elevation) break;
      to--;
    }
    const b = corners[to] as LevelPoint;
    path.push({ x: b.x, y: b.y });
    from = to;
  }
  return path;
}
