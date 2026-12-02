import { describe, expect, test } from "bun:test";
import { createMap, HITBOX_W, SLIP_PX, STEP_PX, stepPosition } from "#src/sim/index.ts";

const WALL_TOP = 160;
const WALL_H = 32;
const GAP_LEFT = 128;

function mapWithGap(gapWidth: number) {
  return createMap({
    mapKey: "slip",
    width: 10,
    height: 10,
    rows: Array.from({ length: 10 }, () => ".".repeat(10)),
    zones: [],
    areas: [],
    spawns: [],
    obstacles: [
      { shape: { type: "rect", x: 0, y: WALL_TOP, w: GAP_LEFT, h: WALL_H } },
      {
        shape: { type: "rect", x: GAP_LEFT + gapWidth, y: WALL_TOP, w: 320 - GAP_LEFT - gapWidth, h: WALL_H },
      },
    ],
  });
}

function walkNorth(gapWidth: number, x: number): { x: number; y: number } {
  const map = mapWithGap(gapWidth);
  const ctx = { map, currentZoneId: null, entry: () => ({ allow: true as const }) };
  let pos = { x, y: 280 };
  for (let t = 0; t < 40; t++) {
    const r = stepPosition(ctx, pos, { dx: 0, dy: -1 });
    pos = { x: r.x, y: r.y };
  }
  return pos;
}

describe("slipping past a frame (spec/_decisions.md: overlapping an edge by up to 6 px is pushed through)", () => {
  const gap = HITBOX_W;
  const centered = GAP_LEFT + gap / 2;

  test("the limit is 6 px", () => {
    expect(SLIP_PX).toBe(6);
  });

  test("a centred avatar goes straight through a gap as wide as its foot box", () => {
    const end = walkNorth(gap, centered);
    expect(end.x).toBe(centered);
    expect(end.y).toBeLessThan(WALL_TOP);
  });

  test.each([1, 3, 6])("overlapping the left frame by %p px: pushed right and through", (overlap) => {
    const end = walkNorth(gap, centered - overlap);
    expect(end.y).toBeLessThan(WALL_TOP);
    expect(end.x).toBeCloseTo(centered, 5);
  });

  test.each([1, 3, 6])("overlapping the right frame by %p px: pushed left and through", (overlap) => {
    const end = walkNorth(gap, centered + overlap);
    expect(end.y).toBeLessThan(WALL_TOP);
    expect(end.x).toBeCloseTo(centered, 5);
  });

  test.each([7, 10, 14])("overlapping a frame by %p px: stops in front of it", (overlap) => {
    for (const x of [centered - overlap, centered + overlap]) {
      const end = walkNorth(gap, x);
      expect(end.x).toBe(x);
      expect(end.y).toBeGreaterThanOrEqual(WALL_TOP + WALL_H);
    }
  });

  test("a gap narrower than the foot box cannot be forced, however it is approached", () => {
    for (const x of [GAP_LEFT - 2, GAP_LEFT + 6, GAP_LEFT + 14]) {
      const end = walkNorth(gap - 2, x);
      expect(end.y).toBeGreaterThanOrEqual(WALL_TOP + WALL_H);
    }
  });

  test("a push never carries the avatar further than one step's worth sideways", () => {
    const map = mapWithGap(gap);
    const ctx = { map, currentZoneId: null, entry: () => ({ allow: true as const }) };
    const start = { x: centered - SLIP_PX, y: WALL_TOP + WALL_H + 1 };
    const r = stepPosition(ctx, start, { dx: 0, dy: -1 });
    expect(Math.abs(r.x - start.x)).toBeLessThanOrEqual(SLIP_PX);
    expect(Math.abs(r.y - start.y)).toBeLessThanOrEqual(STEP_PX);
  });
});
