import { describe, expect, test } from "bun:test";
import type { PlacedRect } from "@xom/core/sim/shapes";
import { extendGateThroughOpening } from "./gate-opening.ts";

const solid = (tx: number, ty: number): PlacedRect => ({
  type: "rect",
  x: tx * 32,
  y: ty * 32,
  w: 32,
  h: 32,
});
const partlyOpen = (tx: number, ty: number): PlacedRect => ({
  type: "rect",
  x: tx * 32,
  y: ty * 32 + 26,
  w: 32,
  h: 6,
});
const flatSolid = (tx: number, ty: number): PlacedRect => ({
  type: "rect",
  x: tx * 32,
  y: ty * 32,
  w: 32,
  h: 32,
});

describe("extendGateThroughOpening", () => {
  test("a partly open tile next to the gate joins the gate, a solid tile stops it", () => {
    const walls = [solid(1, 0), solid(1, 1), partlyOpen(1, 4), solid(1, 5)];
    expect(extendGateThroughOpening({ tx: 1, ty: 2, tw: 1, th: 2 }, walls)).toEqual({
      tx: 1,
      ty: 2,
      tw: 1,
      th: 3,
    });
  });

  test("both ends are extended", () => {
    const walls = [solid(1, 0), partlyOpen(1, 1), partlyOpen(1, 4), solid(1, 5)];
    expect(extendGateThroughOpening({ tx: 1, ty: 2, tw: 1, th: 2 }, walls)).toEqual({
      tx: 1,
      ty: 1,
      tw: 1,
      th: 4,
    });
  });

  test("a gate already flanked by solid tiles is unchanged", () => {
    const walls = [flatSolid(1, 1), flatSolid(1, 4)];
    expect(extendGateThroughOpening({ tx: 1, ty: 2, tw: 1, th: 2 }, walls)).toEqual({
      tx: 1,
      ty: 2,
      tw: 1,
      th: 2,
    });
  });

  test("a horizontal gate extends along x", () => {
    const wall = (tx: number): PlacedRect => ({ type: "rect", x: tx * 32, y: 64, w: 32, h: 32 });
    const gap = (tx: number): PlacedRect => ({ type: "rect", x: tx * 32 + 26, y: 64, w: 6, h: 32 });
    const walls = [wall(0), wall(1), gap(4), wall(5)];
    expect(extendGateThroughOpening({ tx: 2, ty: 2, tw: 2, th: 1 }, walls)).toEqual({
      tx: 2,
      ty: 2,
      tw: 3,
      th: 1,
    });
  });

  test("an opening with no solid tile within two tiles is an error", () => {
    expect(() => extendGateThroughOpening({ tx: 1, ty: 2, tw: 1, th: 2 }, [])).toThrow(
      "would grow by more than 2",
    );
  });
});
