import { describe, expect, test } from "bun:test";
import { DEPTH, worldDepth } from "#src/scene/depth.ts";

// spec/12 §5: floor 0, floor-decor 1, shadows 2, walls 3, y-sorted world 1000 + y (+ x / 100000), indicators 200000+.
describe("depth", () => {
  test("layer values", () => {
    expect([DEPTH.floor, DEPTH.floorDecor, DEPTH.shadows, DEPTH.walls, DEPTH.indicators]).toEqual([
      0, 1, 2, 3, 200000,
    ]);
  });
  test("world depth is 1000 + y", () => {
    expect(worldDepth(0, 320)).toBe(1320);
  });
  test("same y: the larger x is drawn later", () => {
    expect(worldDepth(100, 320)).toBeGreaterThan(worldDepth(99, 320));
    expect(worldDepth(100, 320)).toBeCloseTo(1320.001, 6);
  });
  test("a lower foot is drawn over a higher one", () => {
    expect(worldDepth(0, 321)).toBeGreaterThan(worldDepth(5000, 320));
  });
});
