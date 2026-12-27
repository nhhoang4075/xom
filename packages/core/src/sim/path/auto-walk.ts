import { TILE_PX } from "#src/sim/map.ts";
import { type Intent, STEP_PX } from "#src/sim/movement.ts";
import type { PathContext } from "./path-context.ts";
import { planWalk } from "./path-finder.ts";
import { legClear, legCorner, type PathPoint } from "./path-leg.ts";

export const ARRIVE_PX = STEP_PX / 2;
export const CORRECTION_PX = TILE_PX;
export const STALL_TICKS = 8;
const PROGRESS_PX = 0.5;

export interface AutoWalkEnv {
  position(): PathPoint | null;
  context(): PathContext | null;
}

export interface WalkIntent extends Intent {
  dx: -1 | 0 | 1;
  dy: -1 | 0 | 1;
}

const IDLE: WalkIntent = { dx: 0, dy: 0 };

const heading = (gap: number): -1 | 0 | 1 => (Math.abs(gap) <= ARRIVE_PX ? 0 : gap > 0 ? 1 : -1);

export class AutoWalk {
  private waypoints: PathPoint[] = [];
  private destination: PathPoint | null = null;
  private last: PathPoint | null = null;
  private best = Number.POSITIVE_INFINITY;
  private stalled = 0;
  private replanned = false;
  private refused = false;

  constructor(private readonly env: AutoWalkEnv) {}

  get walking(): boolean {
    return this.waypoints.length > 0;
  }

  walkTo(target: PathPoint): boolean {
    this.cancel();
    this.destination = { x: target.x, y: target.y };
    return this.plan();
  }

  refresh(): void {
    if (this.walking && this.destination) this.walkTo(this.destination);
  }

  cancel(): void {
    this.waypoints = [];
    this.destination = null;
    this.replanned = false;
    this.restartProgress();
  }

  next(): WalkIntent {
    const at = this.env.position();
    if (!at || !this.walking) return IDLE;
    if (this.corrected(at) && !this.replan()) return IDLE;
    this.last = { x: at.x, y: at.y };
    let waypoint = this.waypoints[0];
    while (waypoint && heading(waypoint.x - at.x) === 0 && heading(waypoint.y - at.y) === 0) {
      this.waypoints.shift();
      this.best = Number.POSITIVE_INFINITY;
      waypoint = this.waypoints[0];
    }
    if (!waypoint) {
      this.cancel();
      return IDLE;
    }
    const gap = Math.hypot(waypoint.x - at.x, waypoint.y - at.y);
    this.stalled = gap < this.best - PROGRESS_PX ? 0 : this.stalled + 1;
    this.best = Math.min(this.best, gap);
    if (this.stalled >= STALL_TICKS) return this.replan() ? this.next() : IDLE;
    return { dx: heading(waypoint.x - at.x), dy: heading(waypoint.y - at.y) };
  }

  route(): PathPoint[] {
    let from = this.env.position();
    if (!from || !this.walking) return [];
    const points: PathPoint[] = [{ x: from.x, y: from.y }];
    for (const waypoint of this.waypoints) {
      points.push(legCorner(from, waypoint), waypoint);
      from = waypoint;
    }
    return points;
  }

  private corrected(at: PathPoint): boolean {
    if (!this.last || Math.hypot(at.x - this.last.x, at.y - this.last.y) <= CORRECTION_PX) return false;
    const context = this.env.context();
    const waypoint = this.waypoints[0];
    if (!context || !waypoint) return false;
    this.restartProgress();
    return !legClear(context, at, waypoint, context.elevation);
  }

  private replan(): boolean {
    if (this.replanned || this.refused || !this.plan()) {
      this.cancel();
      return false;
    }
    this.replanned = true;
    return true;
  }

  private plan(): boolean {
    const at = this.env.position();
    const context = this.env.context();
    const plan = at && context && this.destination ? planWalk(context, at, this.destination) : null;
    this.waypoints = plan?.waypoints ?? [];
    this.refused = plan?.refused ?? false;
    this.restartProgress();
    return plan !== null;
  }

  private restartProgress(): void {
    this.last = null;
    this.best = Number.POSITIVE_INFINITY;
    this.stalled = 0;
  }
}
