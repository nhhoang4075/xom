import { TILE_PX } from "@xom/protocol/enums";
import type { ServerMessage } from "@xom/protocol/realtime";
import {
  boxOverlapsStairs,
  elevationAfter,
  GROUND_ELEVATION,
  joins,
  type MapStairs,
  stairsParts,
} from "./elevation.ts";
import type { SimMap } from "./map.ts";
import type { Box } from "./shapes.ts";

export const TICK_HZ = 15;
export const TICK_MS = 1000 / TICK_HZ;
export const SPEED_PX_PER_S = 5 * TILE_PX;
export const STEP_PX = SPEED_PX_PER_S / TICK_HZ;
export const INTENT_TTL_TICKS = 4;
export const MAX_INPUT_AHEAD_TICKS = 16;
export const HITBOX_W = 26;
export const HITBOX_H = 14;
export const SLIP_PX = 6;

export const EPS = 1e-6;

export const footTx = (x: number) => Math.floor(x / TILE_PX);
export const footTy = (y: number) => Math.floor((y - EPS) / TILE_PX);

export type BlockReason = Extract<ServerMessage, { type: "zone:blocked" }>["reason"];

export type EntryVerdict = { allow: true } | { allow: false; reason: BlockReason };

export interface Intent {
  dx: number;
  dy: number;
}

export interface MoveCommand {
  dx: number;
  dy: number;
}

export type Facing = "up" | "down" | "left" | "right";

export function facingFromInput(dx: number, dy: number, fallback: Facing): Facing;
export function facingFromInput(dx: number, dy: number, fallback: Facing | null): Facing | null;
export function facingFromInput(dx: number, dy: number, fallback: Facing | null): Facing | null {
  if (dx < 0) return "left";
  if (dx > 0) return "right";
  if (dy < 0) return "up";
  if (dy > 0) return "down";
  return fallback;
}

export interface IntentState {
  dx: number;
  dy: number;
  taggedTick: number;
}

export const idleIntent = (): IntentState => ({ dx: 0, dy: 0, taggedTick: Number.NEGATIVE_INFINITY });

export function advanceIntent(state: IntentState, input: MoveCommand | null, tick: number): IntentState {
  const next = input ? { dx: input.dx, dy: input.dy, taggedTick: tick } : state;
  if (tick - next.taggedTick > INTENT_TTL_TICKS) return { dx: 0, dy: 0, taggedTick: next.taggedTick };
  return next;
}

export interface Blocked {
  zoneId: string;
  reason: BlockReason;
}

export type MovementMap = Pick<
  SimMap,
  "isBlockedTile" | "overlapsObstacle" | "zoneIdAt" | "onSurface" | "stairs"
>;

export interface StandPoint {
  x: number;
  y: number;
  elevation?: number;
}

export const footBox = ({ x, y }: { x: number; y: number }): Box => ({
  left: x - HITBOX_W / 2,
  right: x + HITBOX_W / 2,
  top: y - HITBOX_H,
  bottom: y,
});

export interface StandContext {
  map: MovementMap;
  currentZoneId: string | null;
  entry: (zoneId: string) => EntryVerdict;
}

function boxFree(map: MovementMap, box: Box, elevation: number): boolean {
  const tx0 = footTx(box.left);
  const tx1 = footTx(box.right - EPS);
  const ty0 = Math.floor(box.top / TILE_PX);
  const ty1 = footTy(box.bottom);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++) if (map.isBlockedTile(tx, ty, elevation)) return false;
  if (elevation !== GROUND_ELEVATION && !map.onSurface(box, elevation)) return false;
  return !map.overlapsObstacle(box, undefined, elevation);
}

function bodyFree(map: MovementMap, x: number, y: number, elevation: number): boolean {
  const box = footBox({ x, y });
  let on: MapStairs | null = null;
  for (const s of map.stairs) {
    if (!joins(s, elevation) || !boxOverlapsStairs(s, box)) continue;
    if (on) return false;
    on = s;
  }
  if (!on) return boxFree(map, box, elevation);
  const parts = stairsParts(on, box, x, y, elevation);
  if (!parts) return false;
  for (let ty = Math.floor(box.top / TILE_PX); ty <= footTy(box.bottom); ty++)
    for (let tx = footTx(box.left); tx <= footTx(box.right - EPS); tx++)
      if (map.isBlockedTile(tx, ty, on.upper)) return false;
  return parts.every((p) => boxFree(map, p.box, p.elevation));
}

export function canStand(
  ctx: StandContext,
  x: number,
  y: number,
  elevation = GROUND_ELEVATION,
): true | { zoneId: string | null; reason: BlockReason | "wall" } {
  const { map } = ctx;
  if (!bodyFree(map, x, y, elevation)) return { zoneId: null, reason: "wall" };
  const zoneId = map.zoneIdAt(footTx(x), footTy(y));
  if (ctx.currentZoneId && zoneId !== ctx.currentZoneId) {
    const exit = ctx.entry(ctx.currentZoneId);
    if (!exit.allow && exit.reason === "locked") return { zoneId: ctx.currentZoneId, reason: "locked" };
  }
  if (zoneId && zoneId !== ctx.currentZoneId) {
    const d = ctx.entry(zoneId);
    if (!d.allow) return { zoneId, reason: d.reason };
  }
  return true;
}

export function elevationTo(
  map: Pick<MovementMap, "stairs">,
  from: StandPoint,
  to: { x: number; y: number },
): number {
  return elevationAfter(map.stairs, from.elevation ?? GROUND_ELEVATION, from, to);
}

export interface StepResult {
  x: number;
  y: number;
  elevation: number;
  moving: boolean;
  blocked: Blocked[];
}

interface Cursor {
  x: number;
  y: number;
  elevation: number;
}

export function stepPosition(ctx: StandContext, pos: StandPoint, intent: Intent): StepResult {
  const { dx, dy } = intent;
  const blocked: Blocked[] = [];
  const elevation = pos.elevation ?? GROUND_ELEVATION;
  if (dx === 0 && dy === 0) return { x: pos.x, y: pos.y, elevation, moving: false, blocked };
  const norm = dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1;
  const cur: Cursor = { x: pos.x, y: pos.y, elevation };
  moveAxis(ctx, cur, "x", dx * STEP_PX * norm, blocked);
  moveAxis(ctx, cur, "y", dy * STEP_PX * norm, blocked);
  return {
    x: cur.x,
    y: cur.y,
    elevation: cur.elevation,
    moving: cur.x !== pos.x || cur.y !== pos.y,
    blocked,
  };
}

const standAfter = (ctx: StandContext, cur: Cursor, x: number, y: number) =>
  canStand(ctx, x, y, elevationTo(ctx.map, cur, { x, y }));

function moveAxis(ctx: StandContext, cur: Cursor, axis: "x" | "y", amount: number, blocked: Blocked[]): void {
  if (amount === 0) return;
  let remaining = Math.abs(amount);
  const sign = Math.sign(amount);
  let slips = 0;
  while (remaining > 0) {
    const d = Math.min(1, remaining);
    const nx = axis === "x" ? cur.x + sign * d : cur.x;
    const ny = axis === "y" ? cur.y + sign * d : cur.y;
    const ne = elevationTo(ctx.map, cur, { x: nx, y: ny });
    const verdict = canStand(ctx, nx, ny, ne);
    if (verdict === true) {
      cur.x = nx;
      cur.y = ny;
      cur.elevation = ne;
      remaining -= d;
      continue;
    }
    const slip = verdict.reason === "wall" && slips < SLIP_PX ? slipDirection(ctx, cur, axis, sign * d) : 0;
    if (slip === 0) {
      if (verdict.zoneId && verdict.reason !== "wall" && !blocked.some((b) => b.zoneId === verdict.zoneId))
        blocked.push({ zoneId: verdict.zoneId, reason: verdict.reason });
      return;
    }
    const to = axis === "x" ? { x: cur.x, y: cur.y + slip } : { x: cur.x + slip, y: cur.y };
    cur.elevation = elevationTo(ctx.map, cur, to);
    cur.x = to.x;
    cur.y = to.y;
    slips++;
    remaining -= d;
  }
}

function slipDirection(ctx: StandContext, cur: Cursor, axis: "x" | "y", step: number): -1 | 0 | 1 {
  for (let k = 1; k <= SLIP_PX; k++)
    for (const side of [1, -1] as const) {
      const sx = axis === "x" ? 0 : side * k;
      const sy = axis === "x" ? side * k : 0;
      const ax = cur.x + sx + (axis === "x" ? step : 0);
      const ay = cur.y + sy + (axis === "y" ? step : 0);
      if (standAfter(ctx, cur, ax, ay) !== true) continue;
      let clear = true;
      for (let j = 1; j <= k && clear; j++)
        clear =
          standAfter(
            ctx,
            cur,
            cur.x + (axis === "x" ? 0 : side * j),
            cur.y + (axis === "x" ? side * j : 0),
          ) === true;
      if (clear) return side;
    }
  return 0;
}

export function zoneAtFoot(map: Pick<SimMap, "zoneIdAt">, x: number, y: number): string | null {
  return map.zoneIdAt(footTx(x), footTy(y));
}
