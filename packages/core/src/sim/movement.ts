import { TILE_PX } from "@xom/protocol/enums";
import type { ServerMessage } from "@xom/protocol/realtime";
import {
  type DoorGate,
  type DoorGateContext,
  type DoorHooks,
  type DoorSubject,
  firstDenial,
} from "./door-gates.ts";
import type { SimMap } from "./map.ts";
import { pointInShape } from "./shapes.ts";

export const TICK_HZ = 15;
export const TICK_MS = 1000 / TICK_HZ;
export const SPEED_PX_PER_S = 5 * TILE_PX;
export const STEP_PX = SPEED_PX_PER_S / TICK_HZ;
export const INTENT_TTL_TICKS = 4;
export const MAX_INPUT_AHEAD_TICKS = 16;
export const HITBOX_W = 28;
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

export type MovementMap = Pick<SimMap, "isBlockedTile" | "overlapsObstacle" | "zoneIdAt">;

export interface StandContext {
  map: MovementMap;
  currentZoneId: string | null;
  entry: (zoneId: string) => EntryVerdict;
}

export function canStand(
  ctx: StandContext,
  x: number,
  y: number,
): true | { zoneId: string | null; reason: BlockReason | "wall" } {
  const { map } = ctx;
  const tx0 = footTx(x - HITBOX_W / 2);
  const tx1 = footTx(x + HITBOX_W / 2 - EPS);
  const ty0 = Math.floor((y - HITBOX_H) / TILE_PX);
  const ty1 = footTy(y);
  for (let ty = ty0; ty <= ty1; ty++)
    for (let tx = tx0; tx <= tx1; tx++)
      if (map.isBlockedTile(tx, ty)) return { zoneId: null, reason: "wall" };
  if (
    map.overlapsObstacle({
      left: x - HITBOX_W / 2,
      right: x + HITBOX_W / 2,
      top: y - HITBOX_H,
      bottom: y,
    })
  )
    return { zoneId: null, reason: "wall" };
  const zoneId = map.zoneIdAt(footTx(x), footTy(y));
  if (zoneId && zoneId !== ctx.currentZoneId) {
    const d = ctx.entry(zoneId);
    if (!d.allow) return { zoneId, reason: d.reason };
  }
  return true;
}

export interface StepResult {
  x: number;
  y: number;
  moving: boolean;
  blocked: Blocked[];
}

export function stepPosition(ctx: StandContext, pos: { x: number; y: number }, intent: Intent): StepResult {
  const { dx, dy } = intent;
  const blocked: Blocked[] = [];
  if (dx === 0 && dy === 0) return { x: pos.x, y: pos.y, moving: false, blocked };
  const norm = dx !== 0 && dy !== 0 ? Math.SQRT1_2 : 1;
  const cur = { x: pos.x, y: pos.y };
  moveAxis(ctx, cur, "x", dx * STEP_PX * norm, blocked);
  moveAxis(ctx, cur, "y", dy * STEP_PX * norm, blocked);
  return { x: cur.x, y: cur.y, moving: cur.x !== pos.x || cur.y !== pos.y, blocked };
}

function moveAxis(
  ctx: StandContext,
  cur: { x: number; y: number },
  axis: "x" | "y",
  amount: number,
  blocked: Blocked[],
): void {
  if (amount === 0) return;
  let remaining = Math.abs(amount);
  const sign = Math.sign(amount);
  let slips = 0;
  while (remaining > 0) {
    const d = Math.min(1, remaining);
    const nx = axis === "x" ? cur.x + sign * d : cur.x;
    const ny = axis === "y" ? cur.y + sign * d : cur.y;
    const verdict = canStand(ctx, nx, ny);
    if (verdict === true) {
      cur.x = nx;
      cur.y = ny;
      remaining -= d;
      continue;
    }
    const slip = verdict.reason === "wall" && slips < SLIP_PX ? slipDirection(ctx, cur, axis, sign * d) : 0;
    if (slip === 0) {
      if (verdict.zoneId && verdict.reason !== "wall" && !blocked.some((b) => b.zoneId === verdict.zoneId))
        blocked.push({ zoneId: verdict.zoneId, reason: verdict.reason });
      return;
    }
    if (axis === "x") cur.y += slip;
    else cur.x += slip;
    slips++;
    remaining -= d;
  }
}

function slipDirection(
  ctx: StandContext,
  cur: { x: number; y: number },
  axis: "x" | "y",
  step: number,
): -1 | 0 | 1 {
  for (let k = 1; k <= SLIP_PX; k++)
    for (const side of [1, -1] as const) {
      const sx = axis === "x" ? 0 : side * k;
      const sy = axis === "x" ? side * k : 0;
      if (
        canStand(ctx, cur.x + sx + (axis === "x" ? step : 0), cur.y + sy + (axis === "y" ? step : 0)) !== true
      )
        continue;
      let clear = true;
      for (let j = 1; j <= k && clear; j++)
        clear =
          canStand(ctx, cur.x + (axis === "x" ? 0 : side * j), cur.y + (axis === "x" ? side * j : 0)) ===
          true;
      if (clear) return side;
    }
  return 0;
}

export function zoneAtFoot(map: Pick<SimMap, "zoneIdAt">, x: number, y: number): string | null {
  return map.zoneIdAt(footTx(x), footTy(y));
}

export interface DoorSync<S extends DoorSubject = DoorSubject> {
  gates?: readonly DoorGate<S>[];
  hooks?: DoorHooks;
  now?: number;
}

type DoorSyncMap = Pick<SimMap, "doors" | "setDoorOpen"> & Partial<Pick<SimMap, "areas" | "isDoorClosedOn">>;

const footBox = (p: DoorSubject) => ({
  left: p.x - HITBOX_W / 2,
  right: p.x + HITBOX_W / 2,
  top: p.y - HITBOX_H,
  bottom: p.y,
});

export function syncDoors<S extends DoorSubject = DoorSubject>(
  map: DoorSyncMap,
  subjects: Iterable<S>,
  sync: DoorSync<S> = {},
): void {
  const list = [...subjects];
  const gates = sync.gates ?? [];
  const context: DoorGateContext = { map: { areas: map.areas ?? [] }, now: sync.now ?? 0 };
  for (const door of map.doors) {
    // TODO(spec/12 §4.3): handle press triggers once an interact message exists in spec/04
    if (door.trigger === "press") continue;
    const open =
      list.some(
        (p) =>
          door.triggers.some((t) => pointInShape(t, p.x, p.y - 1)) &&
          firstDenial(gates, door, p, context).open,
      ) || list.some((p) => map.isDoorClosedOn?.(door.doorKey, footBox(p)));
    if (map.setDoorOpen(door.doorKey, open)) (open ? sync.hooks?.onOpen : sync.hooks?.onClose)?.(door);
  }
}
