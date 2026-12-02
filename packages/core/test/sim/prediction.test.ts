import { describe, expect, test } from "bun:test";
import {
  AvatarPredictor,
  createMap,
  type EntryVerdict,
  type MapData,
  syncDoors,
  TEST_MAP_DATA,
  TEST_ZONE_MEETING,
} from "#src/sim/index.ts";

// Spec numbers (spec/04 §3): 15 Hz ticks (~66.7 ms), 4 tiles/s = 128 px/s, diagonal normalised.
const TICK = 1000 / 15;
const PX_PER_TICK = 128 / 15;
const ALLOW: EntryVerdict = { allow: true };

function make(data: MapData = TEST_MAP_DATA, entry: (z: string) => EntryVerdict = () => ALLOW) {
  const map = createMap(data);
  const p = new AvatarPredictor({ map, entry, syncDoors: (x, y) => syncDoors(map, [{ x, y }]) });
  return p;
}

/** Position once the last local tick is fully drawn (interpolation reaches the tick end one tick later). */
const end = (p: AvatarPredictor, t: number) => p.position(t + TICK);

/** Sends one move per tick for `n` ticks, returns the time of the last tick. */
function walk(p: AvatarPredictor, dx: number, dy: number, n: number, seq0 = 1, t0 = 0): number {
  let t = t0;
  for (let i = 0; i < n; i++) {
    p.input(dx, dy, seq0 + i);
    t += TICK;
    p.advance(t);
  }
  return t;
}

describe("AvatarPredictor", () => {
  test("walks 128 px in one second of 15 ticks; diagonal is normalised", () => {
    const a = make();
    a.reset(200, 130, null, 0, 0);
    const t = walk(a, 1, 0, 15);
    expect(end(a, t).x).toBeCloseTo(200 + 128, 3);
    const b = make();
    b.reset(200, 130, null, 0, 0);
    const tb = walk(b, 1, 1, 15);
    expect(end(b, tb).x).toBeCloseTo(200 + 128 * Math.SQRT1_2, 3);
    expect(end(b, tb).y).toBeCloseTo(130 + 128 * Math.SQRT1_2, 3);
  });

  test("intent expires 300 ms after the last input", () => {
    const a = make();
    a.reset(200, 130, null, 0, 0);
    a.input(1, 0, 1);
    let t = 0;
    for (let i = 0; i < 30; i++) {
      t += TICK;
      a.advance(t);
    }
    // 300 ms = 4.5 ticks: the intent lives for 5 of the 30 ticks at most
    expect(end(a, t).x).toBeLessThanOrEqual(200 + 5 * PX_PER_TICK + 0.01);
    expect(end(a, t).x).toBeGreaterThan(200 + 3 * PX_PER_TICK);
  });

  test("a wall stops the avatar: foot box 28 px wide against the tile at x = 0..32", () => {
    const a = make();
    a.reset(60, 130, null, 0, 0);
    const t = walk(a, -1, 0, 15);
    expect(end(a, t).x).toBeGreaterThanOrEqual(46);
    expect(end(a, t).x).toBeLessThan(47);
  });

  test("a closed door blocks until its trigger opens it", () => {
    const door = { type: "rect", x: 320, y: 96, w: 32, h: 96 } as const;
    const data = (trigger: boolean): MapData => ({
      ...TEST_MAP_DATA,
      obstacles: [{ shape: door, doorKey: "d", when: "closed" }],
      doors: [
        {
          doorKey: "d",
          triggers: trigger
            ? [{ type: "rect", x: 250, y: 96, w: 200, h: 96 }]
            : [{ type: "rect", x: 0, y: 0, w: 1, h: 1 }],
        },
      ],
    });
    const closed = make(data(false));
    closed.reset(200, 130, null, 0, 0);
    const t = walk(closed, 1, 0, 15);
    expect(end(closed, t).x).toBeLessThanOrEqual(306);
    expect(end(closed, t).x).toBeGreaterThan(305);
    const opening = make(data(true));
    opening.reset(200, 130, null, 0, 0);
    const t2 = walk(opening, 1, 0, 15);
    expect(end(opening, t2).x).toBeCloseTo(200 + 128, 3);
  });

  test("a locked zone blocks entry at its edge (tile 14 = 448 px)", () => {
    const locked: EntryVerdict = { allow: false, reason: "locked" };
    const a = make(TEST_MAP_DATA, (z) => (z === TEST_ZONE_MEETING ? locked : ALLOW));
    a.reset(400, 130, null, 0, 0);
    const t = walk(a, 1, 0, 15);
    expect(end(a, t).x).toBeLessThan(448);
    expect(end(a, t).x).toBeGreaterThan(447);
    const open = make();
    open.reset(400, 130, null, 0, 0);
    expect(end(open, walk(open, 1, 0, 15)).x).toBeCloseTo(400 + 128, 3);
  });

  test("reconcile drops inputs <= ack, resets to the server position and replays the rest", () => {
    const a = make();
    a.reset(200, 130, null, 0, 0);
    const t = walk(a, 1, 0, 5);
    expect(a.unconfirmed).toBe(5);
    // the server has applied seq 1..3 only: it is at 200 + 3 steps
    a.reconcile(200 + 3 * PX_PER_TICK, 130, 3, null, t);
    expect(a.unconfirmed).toBe(2);
    expect(end(a, t).x).toBeCloseTo(200 + 5 * PX_PER_TICK, 1);
  });

  test("reconcile is a no-op when the server agrees (rounded position, within 1 px)", () => {
    const a = make();
    a.reset(200, 130, null, 0, 0);
    const t = walk(a, 1, 0, 5);
    const before = end(a, t);
    a.reconcile(Math.round(200 + 5 * PX_PER_TICK), 130, 5, null, t);
    expect(Math.abs(a.position(t + 2000).x - before.x)).toBeLessThan(1);
    expect(a.unconfirmed).toBe(0);
  });

  test("a correction up to 32 px slides, a larger one snaps", () => {
    const small = make();
    small.reset(200, 130, null, 0, 0);
    const t = walk(small, 1, 0, 5);
    const before = small.position(t);
    small.reconcile(200 + 5 * PX_PER_TICK - 20, 130, 5, null, t);
    expect(small.position(t).x).toBeCloseTo(before.x, 1); // no jump at the instant of correction
    expect(small.position(t + 2000).x).toBeCloseTo(200 + 5 * PX_PER_TICK - 20, 1); // converged later

    const big = make();
    big.reset(200, 130, null, 0, 0);
    const tb = walk(big, 1, 0, 5);
    big.reconcile(200 + 5 * PX_PER_TICK - 100, 130, 5, null, tb);
    expect(end(big, tb).x).toBeCloseTo(200 + 5 * PX_PER_TICK - 100, 1);
  });

  test("reset (snapshot) forgets unconfirmed inputs", () => {
    const a = make();
    a.reset(200, 130, null, 0, 0);
    const t = walk(a, 1, 0, 5);
    a.reset(300, 130, null, 9, t);
    expect(a.unconfirmed).toBe(0);
    expect(a.position(t).x).toBe(300);
  });
});
