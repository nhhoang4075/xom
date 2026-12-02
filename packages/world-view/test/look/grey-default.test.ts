import { describe, expect, test } from "bun:test";
import { animationRow } from "#src/look/animations.ts";
import { bakeGreyDefault, greySheetPixels } from "#src/look/grey-default.ts";
import { FRAME_HEIGHT, FRAME_WIDTH, SHEET_HEIGHT, SHEET_WIDTH } from "#src/look/sheet-layout.ts";
import { asFake, surfaceFactory } from "./fake-canvas.ts";

const pixels = greySheetPixels();

function opaqueRows(row: number, column: number): number[] {
  const rows: number[] = [];
  for (let y = 0; y < FRAME_HEIGHT; y++)
    for (let x = 0; x < FRAME_WIDTH; x++)
      if (pixels[((row * FRAME_HEIGHT + y) * SHEET_WIDTH + column * FRAME_WIDTH + x) * 4 + 3] !== 0) {
        rows.push(y);
        break;
      }
  return rows;
}

describe("grey default look (spec/13 §8: a grey shape while a look waits)", () => {
  test("is a 192 x 832 sheet", () => {
    expect(pixels.length).toBe(SHEET_WIDTH * SHEET_HEIGHT * 4);
  });
  test("every used frame has a figure whose feet end on the last row of the frame, the anchor row", () => {
    for (const [name, direction, columns] of [
      ["idle", "down", 4],
      ["walk", "right", 6],
      ["sit", "up", 2],
      ["wave", "down", 4],
    ] as const)
      for (let column = 0; column < columns; column++) {
        const rows = opaqueRows(animationRow(name, direction), column);
        expect(rows.length).toBeGreaterThan(20);
        expect(rows.at(-1)).toBe(FRAME_HEIGHT - 1);
      }
  });
  test("unused columns stay transparent", () => {
    expect(opaqueRows(animationRow("idle", "down"), 4)).toEqual([]);
    expect(opaqueRows(animationRow("sit", "left"), 2)).toEqual([]);
  });
  test("the body bobs with the table of spec/13 §2: idle frames 3 and 4 sit 1 px (2 px at 2x) lower", () => {
    const top = (column: number) => opaqueRows(animationRow("idle", "down"), column)[0] as number;
    expect([top(0), top(1), top(2), top(3)]).toEqual([top(0), top(0), top(0) + 2, top(0) + 2]);
  });
  test("walk frames 2 and 5 bob by 1 px", () => {
    const top = (column: number) => opaqueRows(animationRow("walk", "down"), column)[0] as number;
    expect([0, 1, 2, 3, 4, 5].map((c) => top(c) - top(0))).toEqual([0, 2, 0, 0, 2, 0]);
  });
  test("the figure is grey with the outline colour #2a2433", () => {
    const colours = new Set<string>();
    for (let i = 0; i < pixels.length; i += 4)
      if (pixels[i + 3] !== 0)
        colours.add([...pixels.subarray(i, i + 3)].map((v) => v.toString(16).padStart(2, "0")).join(""));
    expect([...colours].sort()).toEqual(["2a2433", "9a97a3"]);
  });
  test("bakeGreyDefault writes the pixels into a new surface", () => {
    const out = asFake(bakeGreyDefault(surfaceFactory()));
    expect([out.width, out.height]).toEqual([SHEET_WIDTH, SHEET_HEIGHT]);
    expect([...out.data]).toEqual([...pixels]);
  });
});
