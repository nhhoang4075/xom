import { describe, expect, test } from "bun:test";
import { composeLayers, mirrorRightRows } from "#src/look/compose.ts";
import { BUILT_SHEET, MIRROR_ROW_PAIRS, SOURCE_SHEET, sheetHeight, sheetWidth } from "#src/look/layout.ts";
import { blankRgba, type Rgba } from "#src/look/rgba.ts";

const spec = SOURCE_SHEET; // 16 x 32 khung, giữ test nhỏ
const W = sheetWidth(spec);

function setPixel(img: Rgba, x: number, y: number, rgba: [number, number, number, number]): void {
  img.data.set(rgba, (y * img.width + x) * 4);
}
const pixel = (img: Rgba, x: number, y: number) => [
  ...img.data.subarray((y * img.width + x) * 4, (y * img.width + x) * 4 + 4),
];

describe("sheet layout (spec/13 mục 3 và 8)", () => {
  test("source sheet is 96 x 416 and built sheet is 192 x 832", () => {
    expect([sheetWidth(SOURCE_SHEET), sheetHeight(SOURCE_SHEET)]).toEqual([96, 416]);
    expect([sheetWidth(BUILT_SHEET), sheetHeight(BUILT_SHEET)]).toEqual([192, 832]);
  });

  test("left rows 1, 5, 9 mirror into right rows 2, 6, 10", () => {
    expect(MIRROR_ROW_PAIRS).toEqual([
      [1, 2],
      [5, 6],
      [9, 10],
    ]);
  });
});

describe("mirrorRightRows", () => {
  test("flips each frame of the left row into the right row without reordering frames", () => {
    const img = blankRgba(W, sheetHeight(spec));
    // idle left (hàng 1), khung cột 2: một pixel ở mép trái khung
    const frameX = 2 * spec.frameW;
    setPixel(img, frameX, 1 * spec.frameH + 5, [10, 20, 30, 255]);
    const out = mirrorRightRows(img, spec);
    // hàng 2 (right), cùng cột 2, pixel nằm ở mép phải khung
    expect(pixel(out, frameX + spec.frameW - 1, 2 * spec.frameH + 5)).toEqual([10, 20, 30, 255]);
    expect(pixel(out, frameX, 2 * spec.frameH + 5)).toEqual([0, 0, 0, 0]);
    // khung khác của hàng phải vẫn trống
    expect(pixel(out, 0, 2 * spec.frameH + 5)).toEqual([0, 0, 0, 0]);
  });

  test("does not modify its input and overwrites a non-empty right row", () => {
    const img = blankRgba(W, sheetHeight(spec));
    setPixel(img, 3, 2 * spec.frameH + 1, [1, 1, 1, 255]);
    const out = mirrorRightRows(img, spec);
    expect(pixel(img, 3, 2 * spec.frameH + 1)).toEqual([1, 1, 1, 255]);
    expect(pixel(out, 3, 2 * spec.frameH + 1)).toEqual([0, 0, 0, 0]);
  });

  test("rejects a sheet of the wrong size", () => {
    expect(() => mirrorRightRows(blankRgba(10, 10), spec)).toThrow(/bố cục/);
  });
});

describe("composeLayers", () => {
  const base = () => blankRgba(W, sheetHeight(spec));

  test("later layers draw over earlier ones; transparent pixels leave the base untouched", () => {
    const body = base();
    const outfit = base();
    setPixel(body, 4, 4, [200, 100, 50, 255]);
    setPixel(body, 5, 4, [9, 9, 9, 255]);
    setPixel(outfit, 4, 4, [0, 0, 255, 255]);
    const out = composeLayers(
      [
        { rgba: body, mirrorRight: true },
        { rgba: outfit, mirrorRight: true },
      ],
      spec,
    );
    expect(pixel(out, 4, 4)).toEqual([0, 0, 255, 255]);
    expect(pixel(out, 5, 4)).toEqual([9, 9, 9, 255]);
  });

  test("half-transparent pixel blends over the layer below (source-over)", () => {
    const shadowless = base();
    const shadow = base();
    setPixel(shadowless, 1, 1, [255, 255, 255, 255]);
    setPixel(shadow, 1, 1, [0, 0, 0, 128]);
    const out = composeLayers(
      [
        { rgba: shadowless, mirrorRight: false },
        { rgba: shadow, mirrorRight: false },
      ],
      spec,
    );
    const [r, g, b, a] = pixel(out, 1, 1);
    expect(a).toBe(255);
    expect(r).toBeGreaterThan(120);
    expect(r).toBeLessThan(135);
    expect([g, b]).toEqual([r, r]);
  });

  test("mirrorRight false keeps a hand-drawn right row", () => {
    const layer = base();
    setPixel(layer, 7, 2 * spec.frameH + 3, [5, 6, 7, 255]);
    const out = composeLayers([{ rgba: layer, mirrorRight: false }], spec);
    expect(pixel(out, 7, 2 * spec.frameH + 3)).toEqual([5, 6, 7, 255]);
  });
});
