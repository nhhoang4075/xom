import { describe, expect, test } from "bun:test";
import { hueOf, placeholderColor } from "#src/avatar/placeholder-color.ts";

describe("placeholder colour", () => {
  test("hue is stable and in 0..359", () => {
    expect(hueOf("a")).toBe(hueOf("a"));
    expect(hueOf("0198b000-0000-7000-8000-000000000001")).toBeLessThan(360);
  });
  test("hue 0 is HSL(0, 65%, 50%) = rgb(210, 45, 45)", () => {
    // "" hashes to hue 0.
    expect(hueOf("")).toBe(0);
    expect(placeholderColor("")).toBe((210 << 16) | (45 << 8) | 45);
  });
  test("different users usually get different colours", () => {
    expect(placeholderColor("user-a")).not.toBe(placeholderColor("user-b"));
  });
});
