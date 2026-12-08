import { describe, expect, test } from "bun:test";
import { swatchColours } from "#src/look/swatch.ts";

const pixels = (...colours: [number, number, number, number][]) => new Uint8ClampedArray(colours.flat());

describe("swatch colours", () => {
  test("skips the outline and transparent pixels, then takes the largest distinct colours", () => {
    const data = pixels(
      [58, 58, 80, 255],
      [58, 58, 80, 255],
      [58, 58, 80, 255],
      [200, 20, 20, 255],
      [200, 20, 20, 255],
      [205, 25, 25, 255],
      [20, 20, 200, 255],
      [0, 255, 0, 0],
    );
    expect(swatchColours(data, 2)).toEqual(["#c81414", "#1414c8"]);
    expect(swatchColours(data, 1)).toEqual(["#c81414"]);
  });
});
