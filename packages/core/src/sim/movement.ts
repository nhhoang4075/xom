/**
 * Shared avatar movement step (spec/04 §3, spec/12 §3). Pure functions with explicit inputs: the server
 * (`SpaceSim`) and the client (own-avatar prediction) call the SAME code, so both compute identical positions.
 * No I/O, no clock: time (`now`, ms) comes from the caller.
 */
import { TILE_PX } from "@xom/protocol/enums";
import type { ServerMessage } from "@xom/protocol/realtime";
import type { SimMap } from "./map.ts";
import { pointInShape } from "./shapes.ts";

/** Simulation rate: 15 ticks per second (Hz). The world calls `tick()` at this rate (spec 04 §3). */
export const TICK_HZ = 15;
/** One tick in milliseconds (1000 / {@link TICK_HZ} ~ 66.7 ms). */
export const TICK_MS = 1000 / TICK_HZ;
/** Avatar speed: 4 tiles/s = 128 px/s (spec 04 §3); diagonals are normalised. */
export const SPEED_PX_PER_S = 4 * TILE_PX;
/** Maximum distance per tick, pixels. Fixed speed; the client runs the same constant to predict. */
export const STEP_PX = SPEED_PX_PER_S / TICK_HZ;
/** At most 2 inputs per avatar are applied per tick; beyond that the newest are kept (spec 04 §3). */
export const MAX_INPUTS_PER_TICK = 2;
/** An intent older than this (300 ms) with no newer input counts as stopped (spec 04 §3). */
export const INTENT_TTL_MS = 300;
/** Foot box width: 28 px (spec 12 §3). The box spans x - 14 .. x + 14 around the foot point. */
export const HITBOX_W = 28;
/** Foot box height: 14 px (spec 12 §3). The box spans y - 14 .. y; the foot point is the bottom edge (y down). */
export const HITBOX_H = 14;

/** Tolerance used when a coordinate sits exactly on a tile edge. */
export const EPS = 1e-6;

/** Tile column of a foot-box x coordinate. */
export const footTx = (x: number) => Math.floor(x / TILE_PX);
/** Tile row of the foot point (bottom edge belongs to the tile above). */
export const footTy = (y: number) => Math.floor((y - EPS) / TILE_PX);

/** Why a zone refused entry (same values as `zone:blocked.reason`). */
export type BlockReason = Extract<ServerMessage, { type: "zone:blocked" }>["reason"];

/** Result of the zone entry gate. */
export type EntryVerdict = { allow: true } | { allow: false; reason: BlockReason };

/** Movement intent: direction (-1, 0, 1 per axis) and the time it was last refreshed. */
export interface Intent {
  dx: number;
  dy: number;
  at: number;
}

/** A zone that stopped the avatar, with the reason. */
export interface Blocked {
  zoneId: string;
  reason: BlockReason;
}

/** Map queries that movement needs. */
export type MovementMap = Pick<SimMap, "isBlockedTile" | "overlapsObstacle" | "zoneIdAt">;

/** Everything `canStand` and `stepPosition` read besides the position itself. */
export interface StandContext {
  map: MovementMap;
  /** Zone the avatar currently stands in (entering is only checked for other zones). */
  currentZoneId: string | null;
  /** Zone entry gate for a zone the avatar is not in yet. */
  entry: (zoneId: string) => EntryVerdict;
}

/** Keeps only the newest {@link MAX_INPUTS_PER_TICK} queued inputs (in place). */
export function capInputQueue(queue: unknown[]): void {
  if (queue.length > MAX_INPUTS_PER_TICK) queue.splice(0, queue.length - MAX_INPUTS_PER_TICK);
}

/** Applies inputs in order (each replaces the intent), then expires an intent older than {@link INTENT_TTL_MS}. */
export function applyInputs(
  intent: Intent,
  inputs: readonly { dx: number; dy: number }[],
  now: number,
): Intent {
  let cur = intent;
  for (const i of inputs) cur = { dx: i.dx, dy: i.dy, at: now };
  if (now - cur.at > INTENT_TTL_MS) cur = { dx: 0, dy: 0, at: cur.at };
  return cur;
}

/** Static collision (foot box vs blocked tiles and obstacles) plus the zone gate by the foot tile. */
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

/** Result of one movement step. */
export interface StepResult {
  x: number;
  y: number;
  /** Position changed during this step. */
  moving: boolean;
  /** Zones that refused entry during this step (not walls). */
  blocked: Blocked[];
}

/** Moves one tick along the intent: x then y, in 1 px sub-steps, stopping at the first refused sub-step. */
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
  while (remaining > 0) {
    const d = Math.min(1, remaining);
    const nx = axis === "x" ? cur.x + sign * d : cur.x;
    const ny = axis === "y" ? cur.y + sign * d : cur.y;
    const verdict = canStand(ctx, nx, ny);
    if (verdict !== true) {
      if (verdict.zoneId && verdict.reason !== "wall" && !blocked.some((b) => b.zoneId === verdict.zoneId))
        blocked.push({ zoneId: verdict.zoneId, reason: verdict.reason });
      return;
    }
    cur.x = nx;
    cur.y = ny;
    remaining -= d;
  }
}

/** Zone under a foot point, `null` outside every zone. */
export function zoneAtFoot(map: Pick<SimMap, "zoneIdAt">, x: number, y: number): string | null {
  return map.zoneIdAt(footTx(x), footTy(y));
}

/**
 * A door is open while any avatar foot point (x, y - 1) is inside one of its trigger shapes, closed otherwise.
 * Doors with a `press` trigger are skipped.
 */
export function syncDoors(
  map: Pick<SimMap, "doors" | "setDoorOpen">,
  footPoints: Iterable<{ x: number; y: number }>,
): void {
  const points = [...footPoints];
  for (const door of map.doors) {
    // TODO(spec/12 §4.3): handle press triggers once an interact message exists in spec/04
    if (door.trigger === "press") continue;
    const open = points.some((p) => door.triggers.some((t) => pointInShape(t, p.x, p.y - 1)));
    map.setDoorOpen(door.doorKey, open);
  }
}
