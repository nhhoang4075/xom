import { TILE_PX } from "#src/sim/map.ts";
import {
  advanceIntent,
  type EntryVerdict,
  type Facing,
  facingFromInput,
  type IntentState,
  idleIntent,
  type MoveCommand,
  type MovementMap,
  type StandContext,
  stepPosition,
  TICK_MS,
  zoneAtFoot,
} from "#src/sim/movement.ts";

export const SNAP_ERROR_PX = TILE_PX;
export const CORRECTION_TAU_MS = 100;
const MAX_HISTORY = 60;

export interface PredictionEnv {
  map: MovementMap;
  entry: (zoneId: string) => EntryVerdict;
  syncDoors: (x: number, y: number, elevation: number) => void;
}

interface RecordedTick {
  tick: number;
  input: MoveCommand | null;
  intentAfter: IntentState;
}

export class AvatarPredictor {
  private x = 0;
  private y = 0;
  private prevX = 0;
  private prevY = 0;
  private elevation = 0;
  private zoneId: string | null = null;
  private heading: Facing | null = null;
  private stepped = false;
  private intent: IntentState = idleIntent();
  private confirmedIntent: IntentState = idleIntent();
  private history: RecordedTick[] = [];
  private lastTickAt = 0;
  private corrX = 0;
  private corrY = 0;
  private corrAt = 0;

  constructor(private env: PredictionEnv) {}

  get unconfirmed(): number {
    return this.history.length;
  }

  get simulated(): { x: number; y: number; elevation: number; zoneId: string | null } {
    return { x: this.x, y: this.y, elevation: this.elevation, zoneId: this.zoneId };
  }

  get facing(): Facing | null {
    return this.heading;
  }

  get moving(): boolean {
    return this.stepped;
  }

  reset(x: number, y: number, zoneId: string | null, now: number, elevation = 0): void {
    this.x = this.prevX = x;
    this.y = this.prevY = y;
    this.elevation = elevation;
    this.zoneId = zoneId;
    this.heading = null;
    this.stepped = false;
    this.intent = idleIntent();
    this.confirmedIntent = idleIntent();
    this.history = [];
    this.lastTickAt = now;
    this.corrX = this.corrY = 0;
    this.corrAt = now;
  }

  record(tick: number, input: MoveCommand | null, now: number): void {
    const last = this.history[this.history.length - 1];
    if (last && tick <= last.tick) return;
    if (input) this.heading = facingFromInput(input.dx, input.dy, this.heading);
    this.intent = advanceIntent(this.intent, input, tick);
    this.step(this.intent);
    this.lastTickAt = now;
    this.history.push({ tick, input, intentAfter: this.intent });
    if (this.history.length > MAX_HISTORY)
      this.confirmedIntent = this.history.shift()?.intentAfter ?? this.confirmedIntent;
  }

  reconcile(
    sx: number,
    sy: number,
    ackTick: number,
    serverZoneId: string | null,
    now: number,
    serverElevation = 0,
  ): void {
    const before = this.position(now);
    while (this.history.length > 0 && (this.history[0]?.tick ?? Number.POSITIVE_INFINITY) <= ackTick)
      this.confirmedIntent = this.history.shift()?.intentAfter ?? this.confirmedIntent;
    this.x = this.prevX = sx;
    this.y = this.prevY = sy;
    this.elevation = serverElevation;
    this.zoneId = serverZoneId;
    let intent = this.confirmedIntent;
    for (const recorded of this.history) {
      intent = advanceIntent(intent, recorded.input, recorded.tick);
      recorded.intentAfter = intent;
      this.step(intent);
    }
    this.intent = intent;
    const after = this.base(now);
    const ex = before.x - after.x;
    const ey = before.y - after.y;
    const far = Math.hypot(ex, ey) > SNAP_ERROR_PX;
    this.corrX = far ? 0 : ex;
    this.corrY = far ? 0 : ey;
    this.corrAt = now;
  }

  position(now: number): { x: number; y: number } {
    const b = this.base(now);
    const f = Math.exp(-(now - this.corrAt) / CORRECTION_TAU_MS);
    return { x: b.x + this.corrX * f, y: b.y + this.corrY * f };
  }

  private base(now: number): { x: number; y: number } {
    const k = Math.min(1, Math.max(0, (now - this.lastTickAt) / TICK_MS));
    return { x: this.prevX + (this.x - this.prevX) * k, y: this.prevY + (this.y - this.prevY) * k };
  }

  private step(intent: IntentState): void {
    this.prevX = this.x;
    this.prevY = this.y;
    this.env.syncDoors(this.x, this.y, this.elevation);
    const ctx: StandContext = { map: this.env.map, currentZoneId: this.zoneId, entry: this.env.entry };
    const res = stepPosition(ctx, { x: this.x, y: this.y, elevation: this.elevation }, intent);
    this.x = res.x;
    this.y = res.y;
    this.elevation = res.elevation;
    this.stepped = res.moving;
    const target = zoneAtFoot(this.env.map, this.x, this.y);
    if (target !== this.zoneId && (target === null || this.env.entry(target).allow)) this.zoneId = target;
  }
}
