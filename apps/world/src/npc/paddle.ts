import { TICK_MS } from "@xom/core/sim";
import {
  type ClientMessage,
  TABLE_TENNIS_LENGTH,
  TABLE_TENNIS_PADDLE_WIDTH,
  TABLE_TENNIS_WIDTH,
  type TableTennisMatch,
  type TableTennisSeat,
} from "@xom/protocol/realtime";

const center = TABLE_TENNIS_WIDTH / 2;
const reach = TABLE_TENNIS_PADDLE_WIDTH / 2;
const errors = [32, -54, 70, -28, 48, -76, 22, -62, 136, -40];

export function createNpcPaddle(seat: TableTennisSeat) {
  let turn = "";
  let began = 0;
  let nextAim = 0;
  let swung = false;
  let lastDistance = 0;
  let lastFrame = 0;

  return (match: TableTennisMatch | null, now: number): ClientMessage[] => {
    const messages: ClientMessage[] = [];
    if (!match || (match.phase !== "playing" && match.phase !== "serve")) return messages;
    const { matchId, north, south, ball, rally, phase, serving } = match;
    if (!north || !south) return messages;
    const paddle = match[seat];
    if (!paddle) return messages;
    const key = `${matchId}:${north.score}:${south.score}:${phase}:${rally}`;
    const distance = seat === "north" ? ball.y : TABLE_TENNIS_LENGTH - ball.y;
    const incoming = phase === "playing" && (serving === seat) === (rally % 2 === 1);
    const index = (north.score + south.score) * 3 + Math.floor(rally / 2) + (seat === "north" ? 0 : 2);
    if (key !== turn) {
      turn = key;
      began = now;
      nextAim = now + (incoming ? 330 + (index % 4) * 45 : 200);
      swung = false;
      lastDistance = distance;
      lastFrame = now;
    }

    if (now >= nextAim) {
      nextAim = now + 185;
      const target = incoming ? ball.x + (errors[index % errors.length] ?? 0) : center;
      const delta = Math.max(-100, Math.min(100, target - paddle.x));
      if (Math.abs(delta) > 16) {
        const x = Math.max(reach, Math.min(TABLE_TENNIS_WIDTH - reach, paddle.x + delta));
        if (x !== paddle.x) messages.push({ type: "table_tennis:aim", matchId, x });
      }
    }

    const step = ((lastDistance - distance) * TICK_MS) / Math.max(TICK_MS, now - lastFrame);
    if (lastDistance !== distance) {
      lastDistance = distance;
      lastFrame = now;
    }
    const serve = phase === "serve" && serving === seat && now - began >= 1000;
    const attack =
      incoming && index % 5 === 3 && distance <= 2 * step && Math.abs(ball.x - paddle.x) <= reach;
    if (!swung && (serve || attack)) {
      messages.push({ type: "table_tennis:swing", matchId, spin: 0 });
      swung = true;
    }
    return messages;
  };
}
