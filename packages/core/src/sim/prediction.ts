/**
 * Client-side prediction of the player's OWN avatar (spec/04 §3 "Dự đoán"): runs the same movement step as the
 * server at 15 Hz, remembers unconfirmed inputs, and on a server position with `seq` drops confirmed inputs,
 * resets to the server position and replays the rest. Pure: no DOM, no socket, no clock (time is passed in).
 */

import { TILE_PX } from "./map.ts";
import {
  applyInputs,
  capInputQueue,
  type EntryVerdict,
  type Intent,
  type MovementMap,
  type StandContext,
  stepPosition,
  TICK_MS,
  zoneAtFoot,
} from "./movement.ts";

/** Corrections up to one tile slide smoothly; larger ones snap at once (owner-approved default). */
export const SNAP_ERROR_PX = TILE_PX;
/** Time constant of the sliding correction, milliseconds. */
export const CORRECTION_TAU_MS = 100;
/** Local ticks remembered while waiting for the server (about 4 seconds). */
const MAX_HISTORY = 60;
/** After a stall, at most this many ticks are caught up; beyond it the tick clock restarts. */
const MAX_CATCH_UP_TICKS = 5;

/** What the predictor needs from the client's view of the world. */
export interface PredictionEnv {
  map: MovementMap;
  /** Zone entry gate for the own avatar (locked zones count as blocked unless known admitted). */
  entry: (zoneId: string) => EntryVerdict;
  /** Called before every simulated tick with the own foot position so door states follow the same rule as the server. */
  syncDoors: (x: number, y: number) => void;
}

interface LocalTick {
  seq: number;
  dx: number;
  dy: number;
}

/** Predicted state of the own avatar. */
export class AvatarPredictor {
  private x = 0;
  private y = 0;
  private prevX = 0;
  private prevY = 0;
  private zoneId: string | null = null;
  private intent: Intent = { dx: 0, dy: 0, at: Number.NEGATIVE_INFINITY };
  private pending: { seq: number; dx: number; dy: number }[] = [];
  private latestSeq = 0;
  private history: LocalTick[] = [];
  private nextTickAt = 0;
  private lastTickAt = 0;
  private corrX = 0;
  private corrY = 0;
  private corrAt = 0;

  constructor(private env: PredictionEnv) {}

  /** Number of unconfirmed local ticks (for tests and diagnostics). */
  get unconfirmed(): number {
    return this.history.length;
  }

  /** Starts from a server position and forgets all unconfirmed inputs (spec 04 §2 snapshot). */
  reset(x: number, y: number, zoneId: string | null, lastSeq: number, now: number): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.zoneId = zoneId;
    this.intent = { dx: 0, dy: 0, at: Number.NEGATIVE_INFINITY };
    this.pending = [];
    this.history = [];
    this.latestSeq = lastSeq;
    this.nextTickAt = now + TICK_MS;
    this.lastTickAt = now;
    this.corrX = this.corrY = 0;
    this.corrAt = now;
  }

  /** Records an `avatar:move` that was just sent with this `seq`; applied at the next local tick. */
  input(dx: number, dy: number, seq: number): void {
    this.pending.push({ seq, dx, dy });
    capInputQueue(this.pending);
    this.latestSeq = seq;
  }

  /** Runs the local ticks that are due at `now` (fixed 15 Hz). */
  advance(now: number): void {
    if (now - this.nextTickAt > MAX_CATCH_UP_TICKS * TICK_MS) this.nextTickAt = now;
    while (this.nextTickAt <= now + 1e-6) {
      this.tick(this.nextTickAt);
      this.nextTickAt += TICK_MS;
    }
  }

  /** Server position `(sx, sy)` with `ackSeq` (the last `avatar:move` it applied): drop confirmed ticks, reset, replay the rest. */
  reconcile(sx: number, sy: number, ackSeq: number, serverZoneId: string | null, now: number): void {
    const before = this.position(now);
    this.history = this.history.filter((t) => t.seq > ackSeq);
    this.x = this.prevX = sx;
    this.y = this.prevY = sy;
    this.zoneId = serverZoneId;
    for (const t of this.history) this.step(t);
    const after = this.base(now);
    const ex = before.x - after.x;
    const ey = before.y - after.y;
    const far = Math.hypot(ex, ey) > SNAP_ERROR_PX;
    this.corrX = far ? 0 : ex;
    this.corrY = far ? 0 : ey;
    this.corrAt = now;
  }

  /** Position to draw at `now`: interpolated between the last two local ticks, plus the decaying correction. */
  position(now: number): { x: number; y: number } {
    const b = this.base(now);
    const f = Math.exp(-(now - this.corrAt) / CORRECTION_TAU_MS);
    return { x: b.x + this.corrX * f, y: b.y + this.corrY * f };
  }

  private base(now: number): { x: number; y: number } {
    const k = Math.min(1, Math.max(0, (now - this.lastTickAt) / TICK_MS));
    return { x: this.prevX + (this.x - this.prevX) * k, y: this.prevY + (this.y - this.prevY) * k };
  }

  private tick(at: number): void {
    const inputs = this.pending.splice(0);
    this.intent = applyInputs(this.intent, inputs, at);
    const t: LocalTick = { seq: this.latestSeq, dx: this.intent.dx, dy: this.intent.dy };
    this.step(t);
    this.lastTickAt = at;
    this.history.push(t);
    if (this.history.length > MAX_HISTORY) this.history.shift();
  }

  /** One simulated tick with the shared movement step; updates the zone like the server's `syncZone`. */
  private step(t: LocalTick): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.env.syncDoors(this.x, this.y);
    const ctx: StandContext = { map: this.env.map, currentZoneId: this.zoneId, entry: this.env.entry };
    const res = stepPosition(ctx, { x: this.x, y: this.y }, { dx: t.dx, dy: t.dy, at: 0 });
    this.x = res.x;
    this.y = res.y;
    const target = zoneAtFoot(this.env.map, this.x, this.y);
    if (target !== this.zoneId && (target === null || this.env.entry(target).allow)) this.zoneId = target;
  }
}
