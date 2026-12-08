import { describe, expect, test } from "bun:test";
import { createMap, TEAM_OFFICE_MAP_DATA } from "@xom/core/sim";
import {
  DEPTH,
  floorDepth,
  indicatorDepth,
  itemDepth,
  LAYER_DEPTH_STEP,
  WALL_DECOR_LIFT,
  WALL_TIE_BUMP,
  wallTileDepth,
  worldDepth,
} from "#src/scene/depth.ts";
import { drawBandOf } from "#src/scene/draw-band.ts";

const sorted = (x: number, sortY: number, layer = 0) => ({ group: "sorted" as const, x, sortY, layer });

describe("depth", () => {
  test("layer values follow the spec table", () => {
    expect([
      DEPTH.floor,
      DEPTH.floorDecor,
      DEPTH.shadows,
      DEPTH.sortedBase,
      DEPTH.over,
      DEPTH.occludedAvatar,
      DEPTH.indicators,
    ]).toEqual([0, 1, 2, 1000, 100000, 100001, 200000]);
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
  test("a higher elevation is drawn above a lower one, then by y (spec/12 §3.2)", () => {
    expect(worldDepth(0, 100, 0, 1)).toBeGreaterThan(worldDepth(0, 2500, 0, 0));
    expect(worldDepth(0, 100, 0, 1)).toBeGreaterThan(wallTileDepth(0, 2500));
    expect(worldDepth(0, 101, 0, 1)).toBeGreaterThan(worldDepth(0, 100, 0, 1));
    expect(worldDepth(5000, 2560, 0, 8)).toBeLessThan(DEPTH.over);
  });
});

describe("item depth", () => {
  test("a wall-hung item sorts with the wall it hangs on, half a unit above that wall's line", () => {
    const wallLine = 128;
    const hung = itemDepth({ group: "wall-decor", x: 224, sortY: 900, wallSortY: wallLine, layer: 0 });
    expect(hung).toBeCloseTo(1000 + wallLine + 0.5, 2);
    expect(hung).toBeGreaterThan(wallTileDepth(7, wallLine));
    expect(hung).toBeLessThan(worldDepth(60 * 32, wallLine + 1));
    expect(hung).toBeGreaterThan(worldDepth(60 * 32, wallLine));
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

describe("wall tile depth (spec/12 §4.3a: a wall tile is an item sorted by its sort line)", () => {
  test("a wall tile is at 1000 + its sort line, ties add the tile's left x / 100000", () => {
    expect(wallTileDepth(0, 480)).toBeCloseTo(1480 + WALL_TIE_BUMP, 8);
    expect(wallTileDepth(10, 480)).toBeCloseTo(1480.0032 + WALL_TIE_BUMP, 6);
  });
  test("an avatar whose foot is above the sort line of a wall is behind it, one below is in front", () => {
    const line = 480;
    expect(worldDepth(330, line - 1)).toBeLessThan(wallTileDepth(10, line));
    expect(worldDepth(330, line + 1)).toBeGreaterThan(wallTileDepth(10, line));
  });
  test("an avatar exactly on the sort line of a wall is behind it wherever it stands", () => {
    for (const x of [0, 330, 1313, 60 * 32]) expect(worldDepth(x, 480)).toBeLessThan(wallTileDepth(0, 480));
  });
  test("the tie bump is above the largest x term and below a layer step and the wall decor lift", () => {
    expect(WALL_TIE_BUMP).toBeGreaterThan((60 * 32) / 100000);
    expect(WALL_TIE_BUMP).toBeLessThan(LAYER_DEPTH_STEP);
    expect(WALL_TIE_BUMP).toBeLessThan(WALL_DECOR_LIFT);
  });
  test("no wall tile is at the old fixed depth 3", () => {
    expect(wallTileDepth(0, 32)).toBeGreaterThan(1000);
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
  test("an avatar on the lowest row of a 60 x 40 map is still under the over layer, the indicators and the collision overlay", () => {
    const lowestFoot = worldDepth(1920, 40 * 32);
    expect(lowestFoot).toBeLessThan(DEPTH.over);
    expect(lowestFoot).toBeLessThan(DEPTH.collisionDebug);
    expect(lowestFoot).toBeLessThan(indicatorDepth("name", false));
  });
  test("the over layer is above the sorted world, its occlusion copy right above it, both under the debug overlay", () => {
    expect(DEPTH.over).toBe(100000);
    expect(DEPTH.occludedAvatar).toBe(100001);
    expect(DEPTH.occludedAvatar).toBeLessThan(DEPTH.collisionDebug);
  });
});

describe("elevated floors and items (spec/12 §3.2)", () => {
  const podium = { group: "sorted" as const, x: 1696, sortY: 190, layer: 0, elevation: 1 };
  const stage = drawBandOf(createMap(TEAM_OFFICE_MAP_DATA));
  const bridge = drawBandOf(createMap({ ...TEAM_OFFICE_MAP_DATA, obstacles: [] }));

  test("a solid stage adds no band, so front and back are decided by y", () => {
    expect(stage(1712, 189, 1)).toBe(0);
    expect(worldDepth(1712, 180)).toBeLessThan(itemDepth(podium));
    expect(worldDepth(1712, 216)).toBeGreaterThan(itemDepth(podium));
  });

  test("a floor with room underneath is drawn above what is under it", () => {
    expect(bridge(1650, 160, 1)).toBe(1);
    expect(worldDepth(1650, 160, 0, bridge(1650, 160, 1))).toBeGreaterThan(worldDepth(1650, 200));
  });

  test("marks on a raised floor sit above its art and below what stands on it", () => {
    expect(floorDepth(180, 1)).toBeGreaterThan(worldDepth(1700, 161));
    expect(floorDepth(180, 1)).toBeLessThan(itemDepth(podium));
    expect(floorDepth(180, 0)).toBeLessThan(worldDepth(0, 0));
  });
});
