import { describe, expect, test } from "bun:test";
import {
  contributedToNextLevel,
  spaceLevel,
  spaceStars,
  userLevel,
  userXpProgress,
  xpForLevel,
} from "#src/rules/progression.ts";

describe("userLevel", () => {
  test("threshold 50·n·(n−1)", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(10)).toBe(4500);
  });
  test("boundaries", () => {
    expect(userLevel(0)).toBe(1);
    expect(userLevel(-5)).toBe(1);
    expect(userLevel(99)).toBe(1);
    expect(userLevel(100)).toBe(2);
    expect(userLevel(299)).toBe(2);
    expect(userLevel(300)).toBe(3);
    expect(userLevel(4500)).toBe(10);
    expect(userLevel(4499)).toBe(9);
    expect(userLevel(1e12)).toBe(99);
  });
  test("matches xpForLevel at every level", () => {
    for (let n = 1; n <= 99; n++) {
      expect(userLevel(xpForLevel(n))).toBe(n);
      if (n > 1) expect(userLevel(xpForLevel(n) - 1)).toBe(n - 1);
    }
  });
  test("reports XP within the current level and the next threshold, capped at level 99", () => {
    expect(userXpProgress(150)).toEqual({ userLevel: 2, xpInLevel: 50, xpToNextLevel: 200 });
    expect(userXpProgress(300)).toEqual({ userLevel: 3, xpInLevel: 0, xpToNextLevel: 300 });
    expect(userXpProgress(500_000)).toEqual({ userLevel: 99, xpInLevel: 14_900, xpToNextLevel: null });
  });
});

describe("spaceLevel", () => {
  test("thresholds 0 / 1,500 / 5,000 / 12,000", () => {
    expect(spaceLevel(0).level).toBe(1);
    expect(spaceLevel(1499).level).toBe(1);
    expect(spaceLevel(1500).level).toBe(2);
    expect(spaceLevel(5000).itemSlots).toBe(40);
    expect(spaceLevel(5000).storageBytes).toBe(3 * 1024 ** 3);
    expect(spaceLevel(12_000).stageCapacity).toBe(100);
    expect(spaceLevel(1_000_000).level).toBe(4);
  });
  test("remaining to the next level", () => {
    expect(contributedToNextLevel(1000)).toBe(500);
    expect(contributedToNextLevel(12_000)).toBeNull();
  });
});

describe("spaceStars", () => {
  const builtin = [
    { itemKey: "whiteboard" },
    { itemKey: "note_board" },
    { itemKey: "calendar" },
    { itemKey: "cabinet" },
  ];
  test("new space: 1 star, utility 10, scenery 0", () => {
    expect(spaceStars(builtin)).toEqual({ stars: 1, utility: 10, scenery: 0 });
    expect(spaceStars([])).toEqual({ stars: 1, utility: 0, scenery: 0 });
  });
  test("the same function counts once; decor counts at most 3 copies", () => {
    const s = spaceStars([...builtin, { itemKey: "whiteboard" }, ...Array(5).fill({ itemKey: "painting" })]);
    expect(s.utility).toBe(10);
    expect(s.scenery).toBe(9);
  });
  test("upgraded shelves raise utility", () => {
    expect(spaceStars([{ itemKey: "shelf", level: 3 }]).utility).toBe(8);
  });
  test("both axes are needed for 5 stars", () => {
    const decor = [
      "potted_plant",
      "wall_clock",
      "rug",
      "painting",
      "bench",
      "floor_lamp",
      "big_plant",
      "sofa",
    ].flatMap((k) => Array(3).fill({ itemKey: k }));
    const onlyDecor = spaceStars(decor);
    expect(onlyDecor.scenery).toBe(66);
    expect(onlyDecor.stars).toBe(1);
    const full = spaceStars([
      ...builtin,
      ...decor,
      { itemKey: "shelf" },
      { itemKey: "radio" },
      { itemKey: "projector" },
      { itemKey: "fame_board" },
    ]);
    expect(full.utility).toBe(27);
    expect(full.stars).toBe(5);
  });
  test("unknown itemKey is ignored", () => {
    expect(spaceStars([{ itemKey: "nope" }]).stars).toBe(1);
  });
});
