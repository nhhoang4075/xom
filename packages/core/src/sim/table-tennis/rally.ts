import {
  TABLE_TENNIS_LENGTH,
  TABLE_TENNIS_PADDLE_WIDTH,
  TABLE_TENNIS_WIDTH,
  type TableTennisSeat,
} from "@xom/protocol/realtime";

export const PADDLE_MARGIN = TABLE_TENNIS_PADDLE_WIDTH / 2;
const PADDLE_STEP = 85;
const BALL_START_STEP = 46;
const BALL_MAX_STEP = 94;

export type Ball = { x: number; y: number; dx: number; dy: number };

export const otherSeat = (seat: TableTennisSeat): TableTennisSeat => (seat === "north" ? "south" : "north");
export const fieldCenter = () => ({ x: TABLE_TENNIS_WIDTH / 2, y: TABLE_TENNIS_LENGTH / 2 });

export function serveBall(seat: TableTennisSeat, points: number): Ball {
  const dx = points % 4 < 2 ? 15 : -15;
  return { ...fieldCenter(), dx, dy: seat === "north" ? BALL_START_STEP : -BALL_START_STEP };
}

export function stepPaddle(x: number, target: number): number {
  const end = Math.min(TABLE_TENNIS_WIDTH - PADDLE_MARGIN, Math.max(PADDLE_MARGIN, target));
  return x + Math.max(-PADDLE_STEP, Math.min(PADDLE_STEP, end - x));
}

function horizontal(ball: Ball, fraction: number) {
  const x = ball.x + ball.dx * fraction;
  if (x < 0) return { x: -x, dx: -ball.dx };
  if (x > TABLE_TENNIS_WIDTH) return { x: 2 * TABLE_TENNIS_WIDTH - x, dx: -ball.dx };
  return { x, dx: ball.dx };
}

export function stepBall(ball: Ball, paddles: Record<TableTennisSeat, number>): TableTennisSeat | null {
  const y = ball.y + ball.dy;
  if (y > 0 && y < TABLE_TENNIS_LENGTH) {
    Object.assign(ball, horizontal(ball, 1), { y });
    return null;
  }
  const seat = ball.dy < 0 ? "north" : "south";
  const edge = seat === "north" ? 0 : TABLE_TENNIS_LENGTH;
  const at = (edge - ball.y) / ball.dy;
  const { x } = horizontal(ball, at);
  const offset = (x - paddles[seat]) / PADDLE_MARGIN;
  if (Math.abs(offset) > 1) return otherSeat(seat);
  Object.assign(ball, {
    x,
    y: edge,
    dx: offset * 63,
    dy: (seat === "north" ? 1 : -1) * Math.min(BALL_MAX_STEP, Math.abs(ball.dy) + 4),
  });
  Object.assign(ball, horizontal(ball, 1 - at), { y: ball.y + ball.dy * (1 - at) });
  return null;
}
