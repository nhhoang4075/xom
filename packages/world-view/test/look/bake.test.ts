import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import { LookBaker, mirrorRightRows, type SheetImage } from "#src/look/bake.ts";
import { layerPlan } from "#src/look/layer-plan.ts";
import { FRAME_HEIGHT, FRAME_WIDTH, SHEET_HEIGHT, SHEET_WIDTH } from "#src/look/sheet-layout.ts";
import { asFake, FakeCanvas, markedSheet, sheetImage, surfaceFactory } from "./fake-canvas.ts";

const FULL: Look = {
  body: { itemKey: "body_02" },
  outfit: { itemKey: "outfit_01", variant: "10" },
  hair: { itemKey: "hair_26", variant: "07" },
};

const SPEC_ORDER = ["body/body-02.png", "outfit/outfit-01-10.png", "hair/hair-26-07.png"];

const plan = (look: Look = FULL) => layerPlan(look);

function markedLibrary(files: readonly string[]) {
  const sheets = new Map(files.map((file, index) => [file, markedSheet(index + 1)]));
  return (file: string): SheetImage | undefined => {
    const sheet = sheets.get(file);
    return sheet ? sheetImage(sheet) : undefined;
  };
}

describe("mirrorRightRows (spec/13 §3)", () => {
  function leftFrameSheet(row: number, column: number) {
    const sheet = new FakeCanvas(SHEET_WIDTH, SHEET_HEIGHT);
    const x0 = column * FRAME_WIDTH;
    const y0 = row * FRAME_HEIGHT;
    sheet.setPixel(x0, y0 + 10, [1, 0, 0, 255]);
    sheet.setPixel(x0 + FRAME_WIDTH - 1, y0 + 10, [2, 0, 0, 255]);
    sheet.setPixel(x0 + 5, y0 + 20, [3, 0, 0, 255]);
    return sheet;
  }

  test("each frame of the left row is flipped horizontally into the same column of the right row", () => {
    for (const [left, right] of [
      [1, 2],
      [5, 6],
      [9, 10],
    ] as const) {
      const sheet = leftFrameSheet(left, 3);
      mirrorRightRows(sheet.data);
      const x0 = 3 * FRAME_WIDTH;
      const y0 = right * FRAME_HEIGHT;
      expect(sheet.pixel(x0 + FRAME_WIDTH - 1, y0 + 10)).toEqual([1, 0, 0, 255]);
      expect(sheet.pixel(x0, y0 + 10)).toEqual([2, 0, 0, 255]);
      expect(sheet.pixel(x0 + FRAME_WIDTH - 1 - 5, y0 + 20)).toEqual([3, 0, 0, 255]);
    }
  });
  test("frames keep their column: column 3 of the left row does not land in another column", () => {
    const sheet = leftFrameSheet(5, 3);
    mirrorRightRows(sheet.data);
    expect(sheet.pixel(2 * FRAME_WIDTH + 5, 6 * FRAME_HEIGHT + 20)[3]).toBe(0);
    expect(sheet.pixel(4 * FRAME_WIDTH + 5, 6 * FRAME_HEIGHT + 20)[3]).toBe(0);
  });
  test("the down, up and wave rows and the left rows are not changed", () => {
    const sheet = new FakeCanvas(SHEET_WIDTH, SHEET_HEIGHT);
    for (const row of [0, 1, 3, 4, 5, 7, 8, 9, 11, 12])
      sheet.setPixel(4, row * FRAME_HEIGHT + 4, [9, 9, 9, 255]);
    mirrorRightRows(sheet.data);
    for (const row of [0, 1, 3, 4, 5, 7, 8, 9, 11, 12])
      expect(sheet.pixel(4, row * FRAME_HEIGHT + 4)).toEqual([9, 9, 9, 255]);
  });
});

describe("LookBaker (spec/13 §4, §8)", () => {
  test("layers are drawn in the three-step order onto a 192 x 832 canvas", () => {
    const baker = new LookBaker({ createSurface: surfaceFactory(), sheet: markedLibrary(SPEC_ORDER) });
    const out = asFake(baker.bake(plan()));
    expect([out.width, out.height]).toEqual([192, 832]);
    expect(out.drawnMarkers).toEqual([1, 2, 3]);
  });
  test("a later layer covers an earlier one on the same pixel", () => {
    const baker = new LookBaker({ createSurface: surfaceFactory(), sheet: markedLibrary(SPEC_ORDER) });
    expect(asFake(baker.bake(plan())).pixel(0, 0)).toEqual([3, 0, 0, 255]);
  });
  test("a mirrored layer is prepared once per file and reused by the next look", () => {
    const log = { created: [] as FakeCanvas[] };
    const baker = new LookBaker({ createSurface: surfaceFactory(log), sheet: markedLibrary(SPEC_ORDER) });
    baker.bake(plan());
    const afterFirst = log.created.length;
    expect(afterFirst).toBe(4);
    baker.bake(plan());
    expect(log.created.length).toBe(afterFirst + 1);
  });
  test("another variant of the same style is another file and is prepared again", () => {
    const log = { created: [] as FakeCanvas[] };
    const files = [...SPEC_ORDER, "outfit/outfit-01-03.png"];
    const baker = new LookBaker({ createSurface: surfaceFactory(log), sheet: markedLibrary(files) });
    baker.bake(plan());
    const before = log.created.length;
    baker.bake(plan({ ...FULL, outfit: { itemKey: "outfit_01", variant: "03" } }));
    expect(log.created.length).toBe(before + 2);
  });
  test("every layer fills its right row from its left row in the result, hair included", () => {
    for (const layer of ["body", "outfit", "hair"] as const) {
      const sheet = new FakeCanvas(SHEET_WIDTH, SHEET_HEIGHT);
      sheet.setPixel(2, FRAME_HEIGHT + 7, [200, 1, 1, 255]);
      const baker = new LookBaker({ createSurface: surfaceFactory(), sheet: () => sheetImage(sheet) });
      const out = asFake(baker.bake(plan().filter((draw) => draw.layer === layer)));
      expect(out.pixel(FRAME_WIDTH - 1 - 2, 2 * FRAME_HEIGHT + 7)).toEqual([200, 1, 1, 255]);
      expect(out.pixel(2, FRAME_HEIGHT + 7)).toEqual([200, 1, 1, 255]);
    }
  });
  test("a missing sheet and a sheet of the wrong size are refused", () => {
    const missing = new LookBaker({ createSurface: surfaceFactory(), sheet: () => undefined });
    expect(() => missing.bake(plan())).toThrow("body/body-02.png");
    const small = new FakeCanvas(96, 416);
    const wrong = new LookBaker({ createSurface: surfaceFactory(), sheet: () => sheetImage(small) });
    expect(() => wrong.bake(plan())).toThrow("expected 192x832");
  });
  test("the prepared layer cache is bounded: the oldest entry is dropped first", () => {
    const log = { created: [] as FakeCanvas[] };
    const baker = new LookBaker({ createSurface: surfaceFactory(log), sheet: markedLibrary(SPEC_ORDER) }, 2);
    baker.bake(plan());
    const before = log.created.length;
    baker.bake(plan());
    expect(log.created.length - before).toBe(4);
  });
});
