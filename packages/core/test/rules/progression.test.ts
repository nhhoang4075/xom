import { describe, expect, test } from "bun:test";
import {
  contributedToNextLevel,
  spaceLevel,
  spaceStars,
  userLevel,
  xpForLevel,
} from "#src/rules/progression.ts";

describe("userLevel", () => {
  test("ngưỡng 50·n·(n−1)", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(10)).toBe(4500);
  });
  test("biên", () => {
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
  test("khớp xpForLevel với mọi cấp", () => {
    for (let n = 1; n <= 99; n++) {
      expect(userLevel(xpForLevel(n))).toBe(n);
      if (n > 1) expect(userLevel(xpForLevel(n) - 1)).toBe(n - 1);
    }
  });
});

describe("spaceLevel", () => {
  test("ngưỡng 0 / 1.500 / 5.000 / 12.000", () => {
    expect(spaceLevel(0).level).toBe(1);
    expect(spaceLevel(1499).level).toBe(1);
    expect(spaceLevel(1500).level).toBe(2);
    expect(spaceLevel(5000).itemSlots).toBe(40);
    expect(spaceLevel(5000).storageBytes).toBe(3 * 1024 ** 3);
    expect(spaceLevel(12_000).stageCapacity).toBe(100);
    expect(spaceLevel(1_000_000).level).toBe(4);
  });
  test("còn thiếu tới cấp sau", () => {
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
  test("xóm mới: 1 sao, tiện ích 10, cảnh quan 0", () => {
    expect(spaceStars(builtin)).toEqual({ stars: 1, utility: 10, scenery: 0 });
    expect(spaceStars([])).toEqual({ stars: 1, utility: 0, scenery: 0 });
  });
  test("cùng function chỉ tính một lần; trang trí tính tối đa 3 bản", () => {
    const s = spaceStars([...builtin, { itemKey: "whiteboard" }, ...Array(5).fill({ itemKey: "painting" })]);
    expect(s.utility).toBe(10);
    expect(s.scenery).toBe(9);
  });
  test("kệ nâng cấp tăng tiện ích", () => {
    expect(spaceStars([{ itemKey: "shelf", level: 3 }]).utility).toBe(8);
  });
  test("cần cân cả hai trục để lên 5 sao", () => {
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
  test("itemKey lạ bị bỏ qua", () => {
    expect(spaceStars([{ itemKey: "nope" }]).stars).toBe(1);
  });
});
