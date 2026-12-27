import { TICK_MS } from "@xom/core/sim";
import { TABLE_TENNIS_LENGTH, TABLE_TENNIS_WIDTH, type TableTennisMatch } from "@xom/protocol/realtime";

export const TARGET_MARGIN_MS = TICK_MS / 2;
export const MAX_MARGIN_MS = 200;
export const RESTART_GAP_MS = 1_000;
const MARGIN_WINDOW = 45;
const MARGIN_GAIN = 0.1;
const MAX_STRETCH_MS = TICK_MS * 0.05;
const MAX_SHRINK_MS = TICK_MS * 0.1;
const CATCH_UP_SHRINK_MS = TICK_MS * 0.25;

type Paddle = { x: number; swingSeq: number };
export type TableTennisFrame = Pick<
  TableTennisMatch,
  "matchId" | "phase" | "ball" | "lastShot" | "lastBounce"
> & { north: Paddle | null; south: Paddle | null };
type BallPosition = { x: number; y: number; z: number };
type Waypoint = BallPosition & { t: number };
type TimedFrame = {
  frame: TableTennisFrame;
  from: number;
  at: number;
  path: readonly Waypoint[];
  bounceT: number;
};
export type TableTennisTrack = { frames: readonly TimedFrame[]; margins: readonly number[] };
export type TableTennisSample = {
  visible: boolean;
  ball: BallPosition;
  heading: "north" | "south" | null;
  spin: number;
  lastShot: TableTennisFrame["lastShot"];
  lastBounce: TableTennisFrame["lastBounce"];
  north: number | null;
  south: number | null;
  settled: boolean;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const swings = (frame: TableTennisFrame) => (frame.north?.swingSeq ?? 0) + (frame.south?.swingSeq ?? 0);
const isLive = (frame: TableTennisFrame) => frame.phase === "serve" || frame.phase === "playing";
const position = ({ x, y, z }: BallPosition): BallPosition => ({ x, y, z });

function repeatsTick(last: TableTennisFrame, next: TableTennisFrame): boolean {
  const unmoved =
    last.ball.x === next.ball.x &&
    last.ball.y === next.ball.y &&
    last.ball.z === next.ball.z &&
    last.north?.x === next.north?.x &&
    last.south?.x === next.south?.x;
  const inFlight = last.phase === "playing" && next.phase === "playing";
  return unmoved && (inFlight || swings(last) !== swings(next));
}

function pointPath(
  before: BallPosition | null,
  last: BallPosition,
  bounce: { x: number; y: number } | null,
): { path: Waypoint[]; bounceT: number } {
  const start = { ...position(last), t: 0 };
  const dy = before ? last.y - before.y : 0;
  if (!before || dy === 0) return { path: [start], bounceT: 0 };
  const edge = dy > 0 ? TABLE_TENNIS_LENGTH : 0;
  const t = clamp((edge - last.y) / dy, 0, 1);
  const end = bounce
    ? { x: bounce.x, y: bounce.y, z: 0 }
    : {
        x: clamp(last.x + (last.x - before.x) * t, 0, TABLE_TENNIS_WIDTH),
        y: edge,
        z: Math.max(0, last.z + (last.z - before.z) * t),
      };
  return { path: [start, { ...end, t }], bounceT: t };
}

function flightPath(
  last: BallPosition,
  next: BallPosition,
  bounce: { x: number; y: number } | null,
): { path: Waypoint[]; bounceT: number } {
  const start = { ...position(last), t: 0 };
  const end = { ...position(next), t: 1 };
  if (!bounce || (bounce.x === next.x && bounce.y === next.y)) return { path: [start, end], bounceT: 1 };
  const before = Math.abs(bounce.y - last.y);
  const after = Math.abs(next.y - bounce.y);
  const bounceT = before + after === 0 ? 1 : before / (before + after);
  return { path: [start, { x: bounce.x, y: bounce.y, z: 0, t: bounceT }, end], bounceT };
}

export function recordFrame(
  track: TableTennisTrack | null,
  frame: TableTennisFrame,
  arrivedAt: number,
): TableTennisTrack {
  const last = track?.frames.at(-1);
  if (
    !track ||
    !last ||
    last.frame.matchId !== frame.matchId ||
    arrivedAt - last.at > RESTART_GAP_MS ||
    (last.frame.phase === "paused" && frame.phase !== "paused")
  ) {
    const at = arrivedAt + TICK_MS + TARGET_MARGIN_MS;
    const path = [{ ...position(frame.ball), t: 1 }];
    return { frames: [{ frame, from: arrivedAt, at, path, bounceT: 0 }], margins: [TARGET_MARGIN_MS] };
  }
  if (repeatsTick(last.frame, frame))
    return { ...track, frames: [...track.frames.slice(0, -1), { ...last, frame }] };

  const margin = last.at - arrivedAt;
  const late = Math.max(0, -margin);
  const margins = [...track.margins, margin].slice(-MARGIN_WINDOW).map((value) => value + late);
  const shrink =
    margin > MAX_MARGIN_MS
      ? CATCH_UP_SHRINK_MS
      : clamp((Math.min(...margins) - TARGET_MARGIN_MS) * MARGIN_GAIN, -MAX_STRETCH_MS, MAX_SHRINK_MS);
  const from = last.at + late;
  const bounce =
    frame.lastBounce && frame.lastBounce.seq !== last.frame.lastBounce?.seq ? frame.lastBounce : null;
  const pointOver = last.frame.phase === "playing" && frame.phase === "serve";
  const flight = pointOver
    ? pointPath(track.frames.at(-2)?.frame.ball ?? null, last.frame.ball, bounce)
    : flightPath(last.frame.ball, frame.ball, bounce);
  const upcoming = track.frames.findIndex((timed) => timed.at > arrivedAt);
  const kept = track.frames.slice(Math.max(0, (upcoming < 0 ? track.frames.length : upcoming) - 2));
  return {
    frames: [...kept, { frame, from, at: from + TICK_MS - shrink, ...flight }],
    margins: margins.map((value) => value - shrink),
  };
}

function along(path: readonly Waypoint[], t: number): BallPosition {
  const next = path.findIndex((point) => point.t >= t);
  const b = path[next] ?? path.at(-1);
  const a = path[next - 1] ?? b;
  if (!a || !b) return { x: 0, y: 0, z: 0 };
  const share = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
  return { x: mix(a.x, b.x, share), y: mix(a.y, b.y, share), z: mix(a.z, b.z, share) };
}

function headingOf(path: readonly Waypoint[]): TableTennisSample["heading"] {
  const dy = (path.at(-1)?.y ?? 0) - (path[0]?.y ?? 0);
  if (dy === 0) return null;
  return dy < 0 ? "north" : "south";
}

export function sampleTrack(track: TableTennisTrack | null, now: number): TableTennisSample | null {
  const last = track?.frames.at(-1);
  if (!track || !last) return null;
  const index = track.frames.findIndex((timed) => timed.at > now);
  const next = track.frames[index];
  const reached = index < 0 ? last : track.frames[index - 1];
  if (!next || !reached) {
    const { frame, path } = next ?? last;
    return {
      visible: isLive(frame),
      ball: position(frame.ball),
      heading: headingOf(path),
      spin: frame.ball.spin,
      lastShot: frame.lastShot,
      lastBounce: frame.lastBounce,
      north: frame.north?.x ?? null,
      south: frame.south?.x ?? null,
      settled: next === undefined,
    };
  }
  const t = clamp((now - next.from) / (next.at - next.from), 0, 1);
  const paddle = (seat: "north" | "south") => {
    const a = reached.frame[seat];
    const b = next.frame[seat];
    return a && b ? mix(a.x, b.x, t) : (b?.x ?? null);
  };
  return {
    visible: isLive(reached.frame) || isLive(next.frame),
    ball: along(next.path, t),
    heading: headingOf(next.path),
    spin: reached.frame.ball.spin,
    lastShot: reached.frame.lastShot,
    lastBounce: t >= next.bounceT ? next.frame.lastBounce : reached.frame.lastBounce,
    north: paddle("north"),
    south: paddle("south"),
    settled: false,
  };
}

export class TableTennisMotion {
  private track: TableTennisTrack | null = null;
  private readonly listeners = new Set<() => void>();

  record(frame: TableTennisFrame, arrivedAt: number): void {
    this.track = recordFrame(this.track, frame, arrivedAt);
    for (const listener of this.listeners) listener();
  }

  clear(): void {
    this.track = null;
    for (const listener of this.listeners) listener();
  }

  sample(now: number): TableTennisSample | null {
    return sampleTrack(this.track, now);
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}
