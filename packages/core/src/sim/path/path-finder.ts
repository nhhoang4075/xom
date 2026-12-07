import { canStand, STEP_PX, zoneAtFoot } from "#src/sim/movement.ts";
import { NodeQueue } from "./node-queue.ts";
import type { PathContext } from "./path-context.ts";
import { legClear, legCorner, type PathPoint } from "./path-leg.ts";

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

function search(ctx: PathContext, start: PathPoint, goal: PathPoint): PathPoint[] | null {
  const goalFree = canStand(ctx, goal.x, goal.y) === true;
  if (goalFree && legClear(ctx, start, goal)) return [goal];

  const cols = Math.floor(ctx.widthPx / PATH_NODE_PX) + 1;
  const rows = Math.floor(ctx.heightPx / PATH_NODE_PX) + 1;
  const halfCols = cols * 2;
  const standable = new Uint8Array(halfCols * rows * 2);
  const free = (hx: number, hy: number) => {
    const key = hy * halfCols + hx;
    if (standable[key] === 0) standable[key] = canStand(ctx, hx * HALF_PX, hy * HALF_PX) === true ? 1 : 2;
    return standable[key] === 1;
  };
  const pointOf = (node: number): PathPoint => ({
    x: (node % cols) * PATH_NODE_PX,
    y: Math.floor(node / cols) * PATH_NODE_PX,
  });

  const cost = new Float64Array(cols * rows).fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(cols * rows).fill(-1);
  const closed = new Uint8Array(cols * rows);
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
      if (free(i * 2, j * 2) && legClear(ctx, start, p))
        relax(j * cols + i, octile(p.x - start.x, p.y - start.y), -1);
    }

  let nearest = -1;
  let nearestGap = Math.hypot(goal.x - start.x, goal.y - start.y) - 1;
  while (open.size > 0) {
    const node = open.pop() as number;
    if (closed[node]) continue;
    closed[node] = 1;
    const p = pointOf(node);
    const gap = Math.hypot(goal.x - p.x, goal.y - p.y);
    if (goalFree && gap <= PATH_NODE_PX * SEED_REACH && legClear(ctx, p, goal))
      return smooth(ctx, [start, ...trail(parent, node, pointOf), goal]);
    if (gap < nearestGap) {
      nearest = node;
      nearestGap = gap;
    }
    const i = node % cols;
    const j = Math.floor(node / cols);
    for (const [di, dj] of NEIGHBOURS) {
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= cols || nj >= rows) continue;
      const next = nj * cols + ni;
      if (closed[next] || !free(ni * 2, nj * 2) || !free(i * 2 + di, j * 2 + dj)) continue;
      relax(next, (cost[node] as number) + octile(di, dj) * PATH_NODE_PX, node);
    }
  }
  return nearest === -1 ? null : smooth(ctx, [start, ...trail(parent, nearest, pointOf)]);
}

function trail(parent: Int32Array, end: number, pointOf: (node: number) => PathPoint): PathPoint[] {
  const points: PathPoint[] = [];
  for (let node = end; node !== -1; node = parent[node] as number) points.push(pointOf(node));
  return points.reverse();
}

function turns(points: readonly PathPoint[]): PathPoint[] {
  return points.filter((p, i) => {
    const before = points[i - 1];
    const after = points[i + 1];
    if (!before || !after) return true;
    return (p.x - before.x) * (after.y - p.y) !== (p.y - before.y) * (after.x - p.x);
  });
}

function smooth(ctx: PathContext, points: readonly PathPoint[]): PathPoint[] {
  const corners = turns(points);
  const path: PathPoint[] = [];
  let from = 0;
  while (from < corners.length - 1) {
    let to = corners.length - 1;
    while (to > from + 1 && !legClear(ctx, corners[from] as PathPoint, corners[to] as PathPoint)) to--;
    path.push(corners[to] as PathPoint);
    from = to;
  }
  return path;
}
