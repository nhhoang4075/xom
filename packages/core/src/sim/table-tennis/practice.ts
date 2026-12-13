import { TABLE_TENNIS_WIDTH } from "@xom/protocol/realtime";
import {
  type Ball,
  fieldCenter,
  serve,
  servePosition,
  stepBall,
  stepPaddle,
  type TableTennisShot,
} from "./rally.ts";
import { SWING_COOLDOWN_MS, SWING_WINDOW_MS } from "./table-tennis.ts";

export { SWING_COOLDOWN_MS as TABLE_TENNIS_SWING_COOLDOWN_MS };

export const TABLE_TENNIS_PRACTICE_BALLS = 3;
export const TABLE_TENNIS_PRACTICE_FEED_MS = 1_200;
const FEED_X = [500, 330, 670] as const;

export type TableTennisPracticeOutcome = { returned: boolean; shot: TableTennisShot | null };

export type TableTennisPracticeView = {
  phase: "feed" | "playing" | "done";
  ball: { x: number; y: number; z: number; spin: number };
  paddleX: number;
  feederX: number;
  swingSeq: number;
  lastShot: TableTennisShot | null;
  lastBounce: { x: number; y: number; seq: number } | null;
  ballIndex: number;
  outcomes: TableTennisPracticeOutcome[];
};

export class TableTennisPractice {
  private phase: TableTennisPracticeView["phase"] = "feed";
  private ball: Ball;
  private feedAt: number;
  private feederX: number = FEED_X[0];
  private readonly paddle = {
    x: fieldCenter().x,
    target: fieldCenter().x,
    vx: 0,
    swingSeq: 0,
    swingUntil: 0,
    swingSpin: 0,
    cooldownUntil: 0,
  };
  private lastShot: TableTennisShot | null = null;
  private lastBounce: TableTennisPracticeView["lastBounce"] = null;
  private bounceSeq = 0;
  private userShot: TableTennisShot | null = null;
  private readonly outcomes: TableTennisPracticeOutcome[] = [];

  constructor(now: number) {
    this.ball = servePosition("north", this.feederX);
    this.feedAt = now + TABLE_TENNIS_PRACTICE_FEED_MS;
  }

  aim(x: number): void {
    if (Number.isFinite(x)) this.paddle.target = Math.max(0, Math.min(TABLE_TENNIS_WIDTH, x));
  }

  swing(spin: number, now: number): boolean {
    if (this.phase === "done" || !Number.isFinite(spin) || now < this.paddle.cooldownUntil) return false;
    this.paddle.swingSeq += 1;
    this.paddle.cooldownUntil = now + SWING_COOLDOWN_MS;
    this.paddle.swingUntil = now + SWING_WINDOW_MS;
    this.paddle.swingSpin = Math.min(1, Math.max(-1, spin));
    return true;
  }

  tick(now: number): void {
    if (this.phase === "done") return;
    const x = stepPaddle(this.paddle.x, this.paddle.target);
    this.paddle.vx = x - this.paddle.x;
    this.paddle.x = x;
    if (this.phase === "feed") {
      if (now < this.feedAt) return;
      this.lastShot = serve(this.ball, "north", { x: this.feederX, vx: 0, swingSpin: null }, 0);
      this.phase = "playing";
      return;
    }
    const swingSpin = now < this.paddle.swingUntil ? this.paddle.swingSpin : null;
    const step = stepBall(
      this.ball,
      {
        north: { x: this.ball.x, vx: 0, swingSpin: null },
        south: { x: this.paddle.x, vx: this.paddle.vx, swingSpin },
      },
      0,
    );
    if (step.bounce) {
      this.bounceSeq += 1;
      this.lastBounce = { ...step.bounce, seq: this.bounceSeq };
    }
    if (step.hit?.seat === "south") {
      this.userShot = step.hit.shot;
      this.lastShot = step.hit.shot;
      this.paddle.swingUntil = 0;
      return;
    }
    if (step.point === "north") this.finishBall(now, false);
    else if (step.hit || step.point) this.finishBall(now, true);
  }

  view(): TableTennisPracticeView {
    const { x, y, z, spin } = this.ball;
    return {
      phase: this.phase,
      ball: { x, y, z, spin },
      paddleX: this.paddle.x,
      feederX: this.feederX,
      swingSeq: this.paddle.swingSeq,
      lastShot: this.lastShot,
      lastBounce: this.lastBounce,
      ballIndex: Math.min(this.outcomes.length, TABLE_TENNIS_PRACTICE_BALLS - 1),
      outcomes: [...this.outcomes],
    };
  }

  private finishBall(now: number, returned: boolean): void {
    this.outcomes.push({ returned, shot: returned ? this.userShot : null });
    this.userShot = null;
    if (this.outcomes.length >= TABLE_TENNIS_PRACTICE_BALLS) {
      this.phase = "done";
      return;
    }
    this.feederX = FEED_X[this.outcomes.length] ?? fieldCenter().x;
    this.ball = servePosition("north", this.feederX);
    this.lastShot = null;
    this.phase = "feed";
    this.feedAt = now + TABLE_TENNIS_PRACTICE_FEED_MS;
  }
}
