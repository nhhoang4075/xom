import { describe, expect, test } from "bun:test";
import {
  anchorOfFootprint,
  boxesOverlap,
  footprintBottomY,
  sortLineY,
  topLeftOfAnchor,
} from "#src/items/item-geometry.ts";

describe("item geometry", () => {
  test("the bottom of a multi-row footprint is the bottom of its lowest row (meeting table 4 x 2)", () => {
    const table = { tx: 5, ty: 8, tw: 4, th: 2 };
    expect(footprintBottomY(table)).toBe(9 * 32);
    expect(footprintBottomY({ ...table, th: 1 })).toBe(footprintBottomY(table));
  });

  test("a footprint anchor is the bottom-left corner of its bottom-left tile", () => {
    expect(anchorOfFootprint({ tx: 6, ty: 14, tw: 2, th: 1 })).toEqual({ x: 192, y: 480 });
  });

  test("the sprite top-left is one frame height above the bottom-left anchor", () => {
    const frameArtHeight = 48;
    const frameWorldHeight = frameArtHeight * 2;
    expect(topLeftOfAnchor({ x: 192, y: 480 }, frameWorldHeight)).toEqual({ x: 192, y: 384 });
  });

  test("the sort line is measured upward from the anchor", () => {
    expect(sortLineY(320, 20)).toBe(300);
    expect(sortLineY(480, 4)).toBe(476);
  });

  test("boxes that only touch do not overlap", () => {
    const a = { left: 0, top: 0, right: 32, bottom: 32 };
    expect(boxesOverlap(a, { left: 32, top: 0, right: 64, bottom: 32 })).toBe(false);
    expect(boxesOverlap(a, { left: 31, top: 31, right: 64, bottom: 64 })).toBe(true);
  });
});
