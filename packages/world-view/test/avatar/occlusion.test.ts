import { describe, expect, test } from "bun:test";
import {
  BODY_HALF_WIDTH,
  BODY_HEIGHT,
  bodyBox,
  MAX_OCCLUDED_AVATARS,
  OCCLUSION_ALPHA,
  occludedAvatars,
  overlapsOver,
} from "#src/avatar/occlusion.ts";
import { EMPTY_TILE, type TileGrid } from "#src/maps/render-map.ts";

const PAD = 2;
const overWith = (cells: readonly (readonly [number, number])[], width = 10, height = 8): TileGrid => {
  const rows = Array.from({ length: height + 2 * PAD }, () =>
    new Array<number>(width + 2 * PAD).fill(EMPTY_TILE),
  );
  for (const [tx, ty] of cells) (rows[ty + PAD] as number[])[tx + PAD] = 0;
  return { tiles: [{ color: "#ffffff", ops: [] }], rows };
};

describe("occlusion constants (spec/12 §5)", () => {
  test("the copy is drawn at alpha 0.35 for at most 3 avatars", () => {
    expect(OCCLUSION_ALPHA).toBe(0.35);
    expect(MAX_OCCLUDED_AVATARS).toBe(3);
  });
});

describe("bodyBox", () => {
  test("is centred on the foot point and rises 56 px above it", () => {
    expect(bodyBox({ x: 100, y: 200 })).toEqual({
      left: 100 - BODY_HALF_WIDTH,
      right: 100 + BODY_HALF_WIDTH,
      top: 200 - BODY_HEIGHT,
      bottom: 200,
    });
    expect([BODY_HALF_WIDTH * 2, BODY_HEIGHT]).toEqual([24, 56]);
  });
});

describe("overlapsOver", () => {
  const lintel = overWith([[3, 4]]);

  test("a body inside a non-empty over tile overlaps", () => {
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: 4 * 32 + 32 }), lintel, PAD)).toBe(true);
  });

  test("a body that only shares an edge with the tile does not overlap, one pixel in does", () => {
    const tileLeft = 3 * 32;
    expect(overlapsOver(bodyBox({ x: tileLeft - BODY_HALF_WIDTH, y: 4 * 32 + 20 }), lintel, PAD)).toBe(false);
    expect(overlapsOver(bodyBox({ x: tileLeft - BODY_HALF_WIDTH + 1, y: 4 * 32 + 20 }), lintel, PAD)).toBe(
      true,
    );
    const tileTop = 4 * 32;
    const tileBottom = tileTop + 32;
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: tileTop }), lintel, PAD)).toBe(false);
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: tileTop + 1 }), lintel, PAD)).toBe(true);
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: tileBottom + BODY_HEIGHT }), lintel, PAD)).toBe(false);
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: tileBottom + BODY_HEIGHT - 1 }), lintel, PAD)).toBe(
      true,
    );
  });

  test("the head can be under a tile while the feet are not", () => {
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: 5 * 32 + 40 }), lintel, PAD)).toBe(true);
    expect(overlapsOver(bodyBox({ x: 3 * 32 + 16, y: 5 * 32 + 60 }), lintel, PAD)).toBe(false);
  });

  test("empty tiles, tiles of the margin and points outside the grid are handled", () => {
    expect(overlapsOver(bodyBox({ x: 6 * 32, y: 6 * 32 }), lintel, PAD)).toBe(false);
    expect(overlapsOver(bodyBox({ x: -500, y: -500 }), lintel, PAD)).toBe(false);
    expect(overlapsOver(bodyBox({ x: 9999, y: 9999 }), lintel, PAD)).toBe(false);
    expect(overlapsOver(bodyBox({ x: 16, y: -4 }), overWith([[0, -2]]), PAD)).toBe(true);
  });

  test("a map without an over layer never overlaps", () => {
    expect(overlapsOver(bodyBox({ x: 100, y: 100 }), undefined, PAD)).toBe(false);
  });
});

describe("occludedAvatars", () => {
  const over = overWith([[3, 4]]);
  const under = { x: 3 * 32 + 16, y: 4 * 32 + 32 };
  const clear = { x: 8 * 32, y: 7 * 32 };

  test("keeps only the avatars whose body meets the over layer, in order", () => {
    expect(occludedAvatars([clear, under], over, PAD)).toEqual([under]);
    expect(occludedAvatars([clear], over, PAD)).toEqual([]);
  });

  test("looks at the first 3 candidates only", () => {
    const four = [clear, clear, clear, under];
    expect(occludedAvatars(four, over, PAD)).toEqual([]);
    expect(occludedAvatars([under, under, under, under], over, PAD)).toHaveLength(3);
  });
});
