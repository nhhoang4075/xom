import { expect, test } from "bun:test";
import {
  TABLE_TENNIS_PRACTICE_BALLS,
  TABLE_TENNIS_PRACTICE_FEED_MS,
  TableTennisPractice,
} from "#src/sim/index.ts";

const TICK = 1000 / 15;

function run(practice: TableTennisPractice, start: number, ticks: number, each?: (now: number) => void) {
  let now = start;
  for (let i = 0; i < ticks && practice.view().phase !== "done"; i += 1) {
    now += TICK;
    each?.(now);
    practice.tick(now);
  }
  return now;
}

test("practice feeds three balls from the north end and holds each one before serving", () => {
  const practice = new TableTennisPractice(0);
  expect(TABLE_TENNIS_PRACTICE_BALLS).toBe(3);
  expect(practice.view()).toMatchObject({
    phase: "feed",
    ball: { x: 500, y: 90, z: 0 },
    paddleX: 500,
    ballIndex: 0,
    outcomes: [],
  });
  practice.tick(TABLE_TENNIS_PRACTICE_FEED_MS - 1);
  expect(practice.view().phase).toBe("feed");
  practice.tick(TABLE_TENNIS_PRACTICE_FEED_MS);
  expect(practice.view()).toMatchObject({ phase: "playing", lastShot: "normal" });
});

test("a covered ball is returned, an uncovered ball is missed, and the drill ends after three", () => {
  const practice = new TableTennisPractice(0);
  run(practice, 0, 2_000);
  const view = practice.view();
  expect(view.phase).toBe("done");
  expect(view.outcomes).toEqual([
    { returned: true, shot: "normal" },
    { returned: false, shot: null },
    { returned: false, shot: null },
  ]);
  expect(view.lastBounce?.seq).toBeGreaterThan(0);
  expect(practice.swing(0, 1_000_000)).toBe(false);
});

test("the paddle follows the aim at the live paddle speed and a timed swing in the sweet spot smashes", () => {
  const practice = new TableTennisPractice(0);
  let swung = false;
  run(practice, 0, 2_000, (now) => {
    const view = practice.view();
    practice.aim(view.feederX);
    if (view.phase === "playing" && !swung && view.ball.y >= 1600 - 2 * 46) {
      swung = practice.swing(0, now);
    }
    if (view.phase === "feed") swung = false;
  });
  const { outcomes } = practice.view();
  expect(outcomes).toHaveLength(3);
  for (const outcome of outcomes) expect(outcome).toEqual({ returned: true, shot: "smash" });

  const slow = new TableTennisPractice(0);
  slow.aim(1000);
  slow.tick(TICK);
  expect(slow.view().paddleX).toBe(585);
});

test("swings use the live 350 ms cooldown and count a swing sequence", () => {
  const practice = new TableTennisPractice(0);
  expect(practice.swing(0.4, 1_000)).toBe(true);
  expect(practice.swing(0.4, 1_349)).toBe(false);
  expect(practice.swing(-2, 1_350)).toBe(true);
  expect(practice.view().swingSeq).toBe(2);
  expect(practice.swing(Number.NaN, 5_000)).toBe(false);
});
