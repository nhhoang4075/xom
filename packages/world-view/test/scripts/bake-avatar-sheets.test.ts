import { describe, expect, test } from "bun:test";
import { PNG } from "pngjs";
import { bakeAvatarSheets } from "#scripts/bake-avatar-sheets.ts";

function sheet(width: number, height: number, colour: readonly number[]): PNG {
  const png = new PNG({ width, height });
  for (let i = 0; i < png.data.length; i += 4) png.data.set(colour, i);
  return png;
}

const pixel = (png: PNG, x: number, y: number) => [
  ...png.data.subarray((y * png.width + x) * 4, (y * png.width + x) * 4 + 4),
];

describe("bakeAvatarSheets (spec/13 §3, §9)", () => {
  test("a 96 x 416 source becomes a 192 x 832 sheet with nearest-neighbour pixels", () => {
    const written = new Map<string, PNG>();
    const source = sheet(96, 416, [10, 20, 30, 255]);
    source.data.set([200, 0, 0, 255], (5 * source.width + 7) * 4);
    const result = bakeAvatarSheets(
      ["hair/hair-bob.png"],
      () => source,
      (file, png) => written.set(file, png),
    );
    expect(result).toEqual({ baked: ["hair/hair-bob.png"], missing: [] });
    const out = written.get("hair/hair-bob.png") as PNG;
    expect([out.width, out.height]).toEqual([192, 832]);
    expect(pixel(out, 14, 10)).toEqual([200, 0, 0, 255]);
    expect(pixel(out, 15, 11)).toEqual([200, 0, 0, 255]);
    expect(pixel(out, 16, 10)).toEqual([10, 20, 30, 255]);
  });
  test("a catalog file with no source art is listed as missing and writes nothing", () => {
    const written: string[] = [];
    const result = bakeAvatarSheets(
      ["body/body-basic.png", "top/top-tee.png"],
      (file) => (file === "top/top-tee.png" ? sheet(96, 416, [1, 2, 3, 255]) : null),
      (file) => written.push(file),
    );
    expect(result).toEqual({ baked: ["top/top-tee.png"], missing: ["body/body-basic.png"] });
    expect(written).toEqual(["top/top-tee.png"]);
  });
  test("a source of another size stops the build with the file name", () => {
    expect(() =>
      bakeAvatarSheets(
        ["top/top-tee.png"],
        () => sheet(192, 832, [0, 0, 0, 255]),
        () => {},
      ),
    ).toThrow("top/top-tee.png is 192x832, expected 96x416");
  });
});
