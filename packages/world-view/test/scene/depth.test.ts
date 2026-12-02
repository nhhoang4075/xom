import { describe, expect, test } from "bun:test";
import { DEPTH, indicatorDepth, itemDepth, LAYER_DEPTH_STEP, worldDepth } from "#src/scene/depth.ts";

const sorted = (x: number, sortY: number, layer = 0) => ({ group: "sorted" as const, x, sortY, layer });

describe("depth", () => {
  test("layer values follow the spec table", () => {
    expect([
      DEPTH.floor,
      DEPTH.floorDecor,
      DEPTH.shadows,
      DEPTH.walls,
      DEPTH.wallDecor,
      DEPTH.sortedBase,
      DEPTH.indicators,
    ]).toEqual([0, 1, 2, 3, 4, 1000, 200000]);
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

describe("item depth", () => {
  test("a wall-hung item is at depth 4 whatever its sort line", () => {
    expect(itemDepth({ group: "wall-decor", x: 224, sortY: 128, layer: 0 })).toBe(4);
    expect(itemDepth({ group: "wall-decor", x: 224, sortY: 900, layer: 0 })).toBe(4);
  });
  test("a floor decor item is at depth 1 whatever its sort line", () => {
    expect(itemDepth({ group: "floor-decor", x: 64, sortY: 500, layer: 0 })).toBe(1);
  });
  test("a sorted item is at 1000 + sort line, ties add x / 100000", () => {
    expect(itemDepth(sorted(0, 300))).toBe(1300);
    expect(itemDepth(sorted(128, 300))).toBeCloseTo(1300.00128, 8);
    expect(itemDepth(sorted(160, 300))).toBeGreaterThan(itemDepth(sorted(128, 300)));
  });
  test("an avatar whose foot is above the bottom of a 4 x 2 table is behind it, one below is in front", () => {
    const tableBottom = 288;
    const table = itemDepth(sorted(160, tableBottom));
    expect(worldDepth(200, tableBottom - 1)).toBeLessThan(table);
    expect(worldDepth(200, tableBottom + 1)).toBeGreaterThan(table);
  });
  test("an avatar on the sort line of an item is ordered by x", () => {
    expect(worldDepth(300, 288)).toBeGreaterThan(itemDepth(sorted(160, 288)));
    expect(worldDepth(100, 288)).toBeLessThan(itemDepth(sorted(160, 288)));
  });
  test("a higher layer is drawn after a lower one on the same line, but never over a lower foot", () => {
    expect(itemDepth(sorted(192, 1070, 1))).toBeGreaterThan(itemDepth(sorted(192, 1070, 0)));
    expect(itemDepth(sorted(192, 1070, 1))).toBeLessThan(worldDepth(0, 1071));
    expect(LAYER_DEPTH_STEP).toBeLessThan(1);
  });
});

describe("avatar and indicator depth (spec/12 §5)", () => {
  test("an avatar is sorted at 1000 + its foot y", () => {
    expect(worldDepth(640, 1000)).toBeCloseTo(2000.0064, 6);
  });
  test("names and bubbles are indicators: 200000 and above, a bubble over every name, the own ones on top", () => {
    expect(indicatorDepth("name", false)).toBe(200000);
    expect(indicatorDepth("name", true)).toBe(200001);
    expect(indicatorDepth("bubble", false)).toBe(200002);
    expect(indicatorDepth("bubble", true)).toBe(200003);
    expect(indicatorDepth("bubble", false)).toBeGreaterThan(indicatorDepth("name", true));
  });
  test("an avatar on the lowest row of a 60 x 40 map is still under the indicators and the collision overlay", () => {
    const lowestFoot = worldDepth(1920, 40 * 32);
    expect(lowestFoot).toBeLessThan(DEPTH.collisionDebug);
    expect(lowestFoot).toBeLessThan(indicatorDepth("name", false));
  });
});
