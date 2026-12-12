import {
  TABLE_TENNIS_LENGTH,
  TABLE_TENNIS_PADDLE_WIDTH,
  type TABLE_TENNIS_SHOTS,
  TABLE_TENNIS_WIDTH,
  type TableTennisSeat,
} from "@xom/protocol/realtime";

export const PADDLE_MARGIN = TABLE_TENNIS_PADDLE_WIDTH / 2;
export const PADDLE_STEP = 85;
export const BALL_START_STEP = 46;
export const BALL_MAX_STEP = 94;
export const BALL_SMASH_MAX_STEP = 124;
export const RALLY_SPEED_STEP = 2;
export const SMASH_BOOST = 1.38;
export const EDGE_BOOST = 1.15;
export const SWEET_SPOT = 0.75;
export const SPIN_ACCEL_PER_TICK = 2.8;
export const SPIN_SHOT_MIN = 0.45;
export const SIDELINE_SPIN_FACTOR = -0.5;
export const BOUNCE_RESTITUTION = 0.62;
export const SERVE_DEPTH = 90;
export const NET_Y = TABLE_TENNIS_LENGTH / 2;
export const NET_CLEARANCE = 24;
const PADDLE_SPIN_SCALE = 2 * PADDLE_STEP;
const RETURN_ANGLE = 63;
const SERVE_ANGLE = 20;
const ARC = {
  normal: { apex: 150, landing: 0.75 },
  smash: { apex: 70, landing: 0.88 },
} as const;

export type TableTennisShot = (typeof TABLE_TENNIS_SHOTS)[number];
export type Ball = {
  x: number;
  y: number;
  z: number;
  dx: number;
  dy: number;
  vz: number;
  gravity: number;
  spin: number;
  bounced: boolean;
};
export type Hitter = { x: number; vx: number; swingSpin: number | null };
export type BallStep = {
  point: TableTennisSeat | null;
  hit: { seat: TableTennisSeat; shot: TableTennisShot } | null;
  bounce: { x: number; y: number } | null;
};

export const otherSeat = (seat: TableTennisSeat): TableTennisSeat => (seat === "north" ? "south" : "north");
export const fieldCenter = () => ({ x: TABLE_TENNIS_WIDTH / 2, y: TABLE_TENNIS_LENGTH / 2 });
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clampSpin = (value: number) => clamp(value, -1, 1);

export function servePosition(seat: TableTennisSeat, paddleX: number): Ball {
  return {
    x: paddleX,
    y: seat === "north" ? SERVE_DEPTH : TABLE_TENNIS_LENGTH - SERVE_DEPTH,
    z: 0,
    dx: 0,
    dy: 0,
    vz: 0,
    gravity: 0,
    spin: 0,
    bounced: false,
  };
}

export function rallySpeed(rally: number): number {
  return Math.min(BALL_MAX_STEP, BALL_START_STEP + RALLY_SPEED_STEP * rally);
}

export function shotOf(smash: boolean, spin: number): TableTennisShot {
  if (smash) return "smash";
  return Math.abs(spin) >= SPIN_SHOT_MIN ? "spin" : "normal";
}

function launch(ball: Ball, from: TableTennisSeat, speed: number, arc: keyof typeof ARC): void {
  const remaining = from === "north" ? TABLE_TENNIS_LENGTH - ball.y : ball.y;
  const ticks = Math.max(1, (remaining * ARC[arc].landing) / speed);
  const { apex } = ARC[arc];
  ball.dy = (from === "north" ? 1 : -1) * speed;
  ball.z = 0;
  ball.vz = (4 * apex) / ticks;
  ball.gravity = (8 * apex) / (ticks * ticks);
  ball.bounced = false;
}

export function serve(ball: Ball, seat: TableTennisSeat, paddle: Hitter, swingSpin: number): TableTennisShot {
  const spin = clampSpin(swingSpin + paddle.vx / PADDLE_SPIN_SCALE);
  ball.x = paddle.x;
  ball.dx = spin * SERVE_ANGLE;
  ball.spin = spin;
  launch(ball, seat, BALL_START_STEP, "normal");
  return shotOf(false, spin);
}

export function stepPaddle(x: number, target: number): number {
  const end = clamp(target, PADDLE_MARGIN, TABLE_TENNIS_WIDTH - PADDLE_MARGIN);
  return x + clamp(end - x, -PADDLE_STEP, PADDLE_STEP);
}

function horizontal(ball: Ball, fraction: number): { x: number; dx: number; reflected: boolean } {
  const x = ball.x + ball.dx * fraction;
  if (x < 0) return { x: -x, dx: -ball.dx, reflected: true };
  if (x > TABLE_TENNIS_WIDTH) return { x: 2 * TABLE_TENNIS_WIDTH - x, dx: -ball.dx, reflected: true };
  return { x, dx: ball.dx, reflected: false };
}

function fly(ball: Ball, fraction: number): { x: number; y: number } | null {
  const side = horizontal(ball, fraction);
  ball.x = side.x;
  ball.dx = side.dx;
  if (side.reflected) ball.spin *= SIDELINE_SPIN_FACTOR;
  ball.y += ball.dy * fraction;
  const z = ball.z + ball.vz * fraction - (ball.gravity * fraction * fraction) / 2;
  ball.vz -= ball.gravity * fraction;
  if (!ball.bounced && z <= 0 && ball.vz < 0) {
    ball.bounced = true;
    ball.z = 0;
    ball.vz = -ball.vz * BOUNCE_RESTITUTION;
    return { x: ball.x, y: ball.y };
  }
  ball.z = Math.max(0, z);
  return null;
}

export function stepBall(ball: Ball, hitters: Record<TableTennisSeat, Hitter>, rally: number): BallStep {
  ball.dx += ball.spin * SPIN_ACCEL_PER_TICK;
  const y = ball.y + ball.dy;
  if (y > 0 && y < TABLE_TENNIS_LENGTH) return { point: null, hit: null, bounce: fly(ball, 1) };

  const seat = ball.dy < 0 ? "north" : "south";
  const edge = seat === "north" ? 0 : TABLE_TENNIS_LENGTH;
  const at = (edge - ball.y) / ball.dy;
  const bounce = fly(ball, at);
  ball.y = edge;
  const hitter = hitters[seat];
  const offset = (ball.x - hitter.x) / PADDLE_MARGIN;
  if (Math.abs(offset) > 1) return { point: otherSeat(seat), hit: null, bounce };

  const swung = hitter.swingSpin !== null;
  const smash = swung && Math.abs(offset) <= SWEET_SPOT;
  const base = rallySpeed(rally + 1);
  const speed = smash
    ? Math.min(BALL_SMASH_MAX_STEP, base * SMASH_BOOST)
    : swung
      ? Math.min(BALL_SMASH_MAX_STEP, base * EDGE_BOOST)
      : base;
  const spin = clampSpin((hitter.swingSpin ?? 0) + hitter.vx / PADDLE_SPIN_SCALE);
  ball.dx = offset * RETURN_ANGLE;
  ball.spin = spin;
  launch(ball, seat, speed, smash ? "smash" : "normal");
  return { point: null, hit: { seat, shot: shotOf(smash, spin) }, bounce };
}
