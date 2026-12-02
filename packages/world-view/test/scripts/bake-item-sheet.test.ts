import { describe, expect, test } from "bun:test";
import { PNG } from "pngjs";
import { bakeItemSheet } from "#scripts/bake-item-sheet.ts";
import type { ItemKind, ItemPiece } from "#src/maps/render-map.ts";

const RED = [255, 0, 0, 255];
const BLUE = [0, 0, 255, 255];
const GREEN = [0, 255, 0, 255];

function sheetOf(cells: readonly (readonly number[])[]): PNG {
  const png = new PNG({ width: 16 * cells.length, height: 16 });
  cells.forEach((color, index) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) Buffer.from(color).copy(png.data, (y * png.width + index * 16 + x) * 4);
  });
  return png;
}

const pixel = (png: PNG, x: number, y: number) => [
  ...png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4),
];
const piece = (over: Partial<ItemPiece>): ItemPiece => ({
  file: "sheet.png",
  sx: 0,
  sy: 0,
  w: 16,
  h: 16,
  left: 0,
  lift: 0,
  layer: 0,
  ...over,
});

describe("bakeItemSheet", () => {
  const sheet = sheetOf([RED, BLUE, GREEN]);
  const load = () => sheet;

  test("a piece sits at its left offset and lift above the frame bottom, scaled 2x", () => {
    const kind: ItemKind = {
      key: "item_test",
      frame: { w: 32, h: 32 },
      states: [{ name: "default", pieces: [piece({}), piece({ sx: 16, left: 16, lift: 16 })] }],
    };
    const png = bakeItemSheet(kind, load);
    expect([png.width, png.height]).toEqual([64, 64]);
    expect(pixel(png, 0, 63)).toEqual(RED);
    expect(pixel(png, 31, 32)).toEqual(RED);
    expect(pixel(png, 32, 31)).toEqual(BLUE);
    expect(pixel(png, 63, 0)).toEqual(BLUE);
    expect(pixel(png, 0, 0)[3]).toBe(0);
    expect(pixel(png, 63, 63)[3]).toBe(0);
  });

  test("a mask draws only the listed 16 x 16 cells", () => {
    const kind: ItemKind = {
      key: "item_test",
      frame: { w: 32, h: 16 },
      states: [{ name: "default", pieces: [piece({ w: 32, mask: [[1, 0]] })] }],
    };
    const png = bakeItemSheet(kind, load);
    expect(pixel(png, 10, 10)[3]).toBe(0);
    expect(pixel(png, 40, 10)).toEqual(BLUE);
  });

  test("a later piece is drawn over an earlier one", () => {
    const kind: ItemKind = {
      key: "item_test",
      frame: { w: 16, h: 16 },
      states: [{ name: "default", pieces: [piece({}), piece({ sx: 32 })] }],
    };
    expect(pixel(bakeItemSheet(kind, load), 5, 5)).toEqual(GREEN);
  });

  test("each state is one column of the sheet, in order", () => {
    const kind: ItemKind = {
      key: "item_door",
      frame: { w: 16, h: 16 },
      states: [
        { name: "default", pieces: [piece({})] },
        { name: "open", pieces: [piece({ sx: 16 })] },
      ],
    };
    const png = bakeItemSheet(kind, load);
    expect(png.width).toBe(64);
    expect(pixel(png, 5, 5)).toEqual(RED);
    expect(pixel(png, 32 + 5, 5)).toEqual(BLUE);
  });

  test("an animated door has one column per frame and column c holds source frame c", () => {
    const kind: ItemKind = {
      key: "item_door",
      frame: { w: 16, h: 16 },
      doorFrames: 3,
      states: [
        { name: "default", pieces: [piece({})] },
        { name: "open", pieces: [piece({ sx: 32 })] },
      ],
    };
    const png = bakeItemSheet(kind, load);
    expect([png.width, png.height]).toEqual([96, 32]);
    expect(pixel(png, 5, 5)).toEqual(RED);
    expect(pixel(png, 32 + 5, 5)).toEqual(BLUE);
    expect(pixel(png, 64 + 5, 5)).toEqual(GREEN);
  });

  test("a piece that does not change between the door states stays on its source cell in every frame", () => {
    const kind: ItemKind = {
      key: "item_door",
      frame: { w: 32, h: 16 },
      doorFrames: 3,
      states: [
        { name: "default", pieces: [piece({}), piece({ left: 16 })] },
        { name: "open", pieces: [piece({ sx: 32 }), piece({ left: 16 })] },
      ],
    };
    const png = bakeItemSheet(kind, load);
    expect(png.width).toBe(192);
    for (let column = 0; column < 3; column++) expect(pixel(png, column * 64 + 40, 5)).toEqual(RED);
    expect(pixel(png, 64 + 5, 5)).toEqual(BLUE);
  });

  test("an open piece that is not the last frame after the closed piece is an error", () => {
    const kind: ItemKind = {
      key: "item_door",
      frame: { w: 16, h: 16 },
      doorFrames: 3,
      states: [
        { name: "default", pieces: [piece({})] },
        { name: "open", pieces: [piece({ sx: 16 })] },
      ],
    };
    expect(() => bakeItemSheet(kind, load)).toThrow();
  });
});
