import { expect, test } from "bun:test";
import { TableTennisPractice, TICK_MS } from "@xom/core/sim";
import {
  MAX_MARGIN_MS,
  RESTART_GAP_MS,
  recordFrame,
  sampleTrack,
  TARGET_MARGIN_MS,
  type TableTennisFrame,
  type TableTennisTrack,
} from "#src/lib/world/table-tennis-track.ts";

const STEP = 46;
const DISPLAY_MS = 1000 / 60;

const frame = (overrides: Partial<TableTennisFrame> = {}): TableTennisFrame => ({
  matchId: "match",
  phase: "playing",
  ball: { x: 500, y: 90, z: 0, spin: 0 },
  lastShot: "normal",
  lastBounce: null,
  north: { x: 500, swingSeq: 1 },
  south: { x: 500, swingSeq: 0 },
  ...overrides,
});
const at = (y: number, z = 20, x = 500) => ({ x, y, z, spin: 0 });
const record = (frames: readonly { frame: TableTennisFrame; at: number }[]) =>
  frames.reduce<TableTennisTrack | null>((track, item) => recordFrame(track, item.frame, item.at), null);
const sampled = (track: TableTennisTrack | null, now: number) => {
  const sample = sampleTrack(track, now);
  if (!sample) throw new Error("Nothing recorded");
  return sample;
};
const endOf = (track: TableTennisTrack | null) => track?.frames.at(-1)?.at ?? 0;

function drawn(frames: readonly { frame: TableTennisFrame; at: number }[], until: number) {
  let track: TableTennisTrack | null = null;
  let next = 0;
  const samples = [];
  for (let now = frames[0]?.at ?? 0; now < until; now += DISPLAY_MS) {
    for (let item = frames[next]; item && item.at <= now; item = frames[next]) {
      track = recordFrame(track, item.frame, item.at);
      next += 1;
    }
    samples.push({ now, ...sampled(track, now) });
  }
  return samples;
}

test("nothing recorded draws nothing and a single frame stays where World put it", () => {
  expect(sampleTrack(null, 0)).toBeNull();
  const track = recordFrame(null, frame({ ball: at(400) }), 0);
  expect(sampled(track, 0)).toMatchObject({ visible: true, ball: { x: 500, y: 400, z: 20 }, settled: false });
  expect(sampled(track, 10_000)).toMatchObject({ ball: { y: 400 }, settled: true });
});

test("steady frames draw a constant speed about 100 ms behind World", () => {
  const frames = Array.from({ length: 20 }, (_, i) => ({
    frame: frame({
      ball: at(90 + STEP * i, 20 + i, 500 + i),
      north: { x: 300 + 10 * i, swingSeq: 1 },
    }),
    at: i * TICK_MS,
  }));
  const track = record(frames.slice(0, 10));
  expect(sampled(track, 9 * TICK_MS + 0.1).ball.y).toBeCloseTo(90 + STEP * 7.5, 0);
  expect(endOf(track) - 9 * TICK_MS).toBeCloseTo(TICK_MS + TARGET_MARGIN_MS);
  const samples = drawn(frames, 19 * TICK_MS).filter((sample) => sample.now > 2 * TICK_MS);
  const perDisplayFrame = (STEP * DISPLAY_MS) / TICK_MS;
  for (const [i, sample] of samples.entries()) {
    const previous = samples[i - 1];
    if (!previous) continue;
    expect(sample.ball.y - previous.ball.y).toBeCloseTo(perDisplayFrame, 5);
    expect(sample.heading).toBe("south");
    expect(sample.north).toBeGreaterThan(previous.north ?? 0);
  }
});

test("late and bunched frames neither stop nor jump once the buffer has seen the jitter", () => {
  const delays = [0, 70, 5, 60, 10, 65, 0, 45, 70, 3];
  let arrived = 0;
  const frames = Array.from({ length: 30 }, (_, i) => {
    arrived = Math.max(arrived, i * TICK_MS + (delays[i % delays.length] ?? 0));
    return { frame: frame({ ball: at(90 + STEP * i) }), at: arrived };
  });
  const samples = drawn(frames, 29 * TICK_MS).filter((sample) => sample.now > 4 * TICK_MS);
  const perDisplayFrame = (STEP * DISPLAY_MS) / TICK_MS;
  for (const [i, sample] of samples.entries()) {
    const previous = samples[i - 1];
    if (!previous) continue;
    const moved = sample.ball.y - previous.ball.y;
    expect(moved).toBeGreaterThan(perDisplayFrame * 0.9);
    expect(moved).toBeLessThan(perDisplayFrame * 1.15);
  }
});

test("a stall holds the ball, then it continues from the same place without a jump", () => {
  const frames = Array.from({ length: 30 }, (_, i) => ({
    frame: frame({ ball: at(90 + STEP * i) }),
    at: i < 5 || i > 11 ? i * TICK_MS : 11 * TICK_MS,
  }));
  const samples = drawn(frames, 29 * TICK_MS);
  const biggest = Math.max(
    ...samples.map((sample, i) => sample.ball.y - (samples[i - 1]?.ball.y ?? sample.ball.y)),
  );
  expect(biggest).toBeLessThan(((STEP * DISPLAY_MS) / TICK_MS) * 1.4);
});

test("extra delay after a stall is capped and goes away once frames are steady again", () => {
  const steady = (count: number) =>
    record(
      Array.from({ length: count }, (_, i) => ({
        frame: frame({ ball: at(90 + i) }),
        at: i < 5 || i > 11 ? i * TICK_MS : 11 * TICK_MS,
      })),
    );
  const delay = (count: number) => endOf(steady(count)) - (count - 1) * TICK_MS - TICK_MS;
  expect(delay(13)).toBeGreaterThan(MAX_MARGIN_MS);
  expect(delay(40)).toBeLessThan(MAX_MARGIN_MS + TICK_MS * 0.05);
  expect(delay(200)).toBeCloseTo(TARGET_MARGIN_MS, 0);
});

test("the ball touches the table exactly at lastBounce and the ring waits for it", () => {
  const bounce = { x: 540, y: 1200, seq: 3 };
  const track = record([
    { frame: frame({ ball: at(1154, 30, 530) }), at: 0 },
    { frame: frame({ ball: at(1200, 0, 540), lastBounce: bounce }), at: TICK_MS },
    { frame: frame({ ball: at(1246, 18, 550), lastBounce: bounce }), at: 2 * TICK_MS },
  ]);
  const landing = track?.frames.at(-2)?.at ?? 0;
  expect(sampled(track, landing - 1).lastBounce).toBeNull();
  expect(sampled(track, landing)).toMatchObject({ ball: { x: 540, y: 1200, z: 0 }, lastBounce: bounce });
});

test("a bounce whose own frame is missing is still drawn on the way to the next one", () => {
  const bounce = { x: 540, y: 1200, seq: 3 };
  const track = record([
    { frame: frame({ ball: at(1154, 30, 530) }), at: 0 },
    { frame: frame({ ball: at(1246, 18, 550), lastBounce: bounce }), at: TICK_MS },
  ]);
  const middle = ((track?.frames[0]?.at ?? 0) + endOf(track)) / 2;
  expect(sampled(track, middle).ball.y).toBeCloseTo(1200);
  expect(sampled(track, middle).ball.z).toBeCloseTo(0);
  expect(sampled(track, middle - 5).lastBounce).toBeNull();
  expect(sampled(track, middle + 1).lastBounce).toEqual(bounce);
});

test("a swing sent between ticks adds no time and shows its seq at once", () => {
  const before = record([
    { frame: frame({ ball: at(400) }), at: 0 },
    { frame: frame({ ball: at(446) }), at: TICK_MS },
  ]);
  const swung = frame({ ball: at(446), south: { x: 500, swingSeq: 1 } });
  const after = recordFrame(before, swung, TICK_MS + 20);
  expect(endOf(after)).toBe(endOf(before));
  expect(after.frames).toHaveLength(2);
  expect(after.frames.at(-1)?.frame).toBe(swung);
});

test("a lost point runs off the end before the ball returns to the server", () => {
  const track = record([
    { frame: frame({ ball: at(1500, 40, 480) }), at: 0 },
    { frame: frame({ ball: at(1560, 34, 500) }), at: TICK_MS },
    { frame: frame({ phase: "serve", ball: at(1510, 0, 300), lastShot: null }), at: 2 * TICK_MS },
  ]);
  const start = track?.frames.at(-2)?.at ?? 0;
  const end = endOf(track);
  const crossing = sampled(track, start + (end - start) * (40 / 60));
  expect(crossing.ball.y).toBeCloseTo(1600);
  expect(crossing.ball.x).toBeCloseTo(500 + 20 * (40 / 60));
  expect(sampled(track, end - 0.1).ball.y).toBeCloseTo(1600);
  expect(sampled(track, end).ball).toEqual({ x: 300, y: 1510, z: 0 });
});

test("a result keeps the ball until it reaches the end, then hides it", () => {
  const track = record([
    { frame: frame({ ball: at(1560) }), at: 0 },
    { frame: frame({ phase: "result", ball: at(1600) }), at: TICK_MS },
  ]);
  expect(sampled(track, endOf(track) - 1).visible).toBe(true);
  expect(sampled(track, endOf(track))).toMatchObject({ visible: false, settled: true });
});

test("another match, a pause and a long silence start over instead of sliding", () => {
  const start = record([
    { frame: frame({ ball: at(400) }), at: 0 },
    { frame: frame({ ball: at(446) }), at: TICK_MS },
  ]);
  const next = frame({ ball: at(1200) });
  const rematch = recordFrame(start, { ...next, matchId: "other" }, 2 * TICK_MS);
  expect(sampled(rematch, 2 * TICK_MS).ball.y).toBe(1200);
  const silent = endOf(start) + RESTART_GAP_MS + 1;
  expect(sampled(recordFrame(start, next, silent), silent).ball.y).toBe(1200);
  const paused = recordFrame(start, frame({ phase: "paused", ball: at(446) }), 2 * TICK_MS);
  expect(sampled(recordFrame(paused, next, 400), 400).ball.y).toBe(1200);
});

test("a simulated rally over a jittery connection never moves the ball faster than World does", () => {
  const practice = new TableTennisPractice(0);
  const frames: { frame: TableTennisFrame; at: number }[] = [];
  let arrived = 0;
  let seed = 7;
  for (let tick = 0; practice.view().phase !== "done"; tick += 1) {
    const now = tick * TICK_MS;
    practice.aim(practice.view().ball.x);
    practice.tick(now);
    const view = practice.view();
    seed = (seed * 16_807) % 2_147_483_647;
    arrived = Math.max(arrived, now + 80 + (seed % 90));
    frames.push({
      at: arrived,
      frame: frame({
        phase: view.phase === "feed" ? "serve" : view.phase === "done" ? "result" : "playing",
        ball: view.ball,
        lastShot: view.lastShot,
        lastBounce: view.lastBounce,
        north: { x: view.feederX, swingSeq: 0 },
        south: { x: view.paddleX, swingSeq: view.swingSeq },
      }),
    });
  }
  const bounces = new Set(frames.flatMap(({ frame: item }) => item.lastBounce?.seq ?? []));
  expect(bounces.size).toBeGreaterThanOrEqual(3);
  const seen = new Set<number>();
  let previous: ReturnType<typeof drawn>[number] | null = null;
  const fastest = 94 * (DISPLAY_MS / TICK_MS) * 1.34;
  for (const sample of drawn(frames, arrived + 500)) {
    if (sample.lastBounce) seen.add(sample.lastBounce.seq);
    if (previous && sample.lastShot && previous.lastShot)
      expect(Math.abs(sample.ball.y - previous.ball.y)).toBeLessThan(fastest);
    previous = sample;
  }
  expect(seen).toEqual(bounces);
});
