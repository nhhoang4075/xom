import { describe, expect, test } from "bun:test";
import {
  changesColours,
  channelMapping,
  parseHex,
  recolourMapping,
  swapPalette,
} from "#src/look/palette-swap.ts";

const rgba = (hex: string, alpha = 255) => [...parseHex(hex), alpha];
const pixels = (...colours: number[][]) => new Uint8ClampedArray(colours.flat());

describe("palette swap on locked colour bands (spec/13 §5)", () => {
  test("the skin band #ffe0c7 #f2c09b #d99a74 #b0714f becomes the ramp of tone_8, one colour per step", () => {
    const data = pixels(rgba("#ffe0c7"), rgba("#f2c09b"), rgba("#d99a74"), rgba("#b0714f"));
    swapPalette(data, channelMapping({ channel: "skin", variant: "tone_8" }));
    expect([...data]).toEqual([
      ...rgba("#7f5238"),
      ...rgba("#643f2a"),
      ...rgba("#4b2e1f"),
      ...rgba("#331f15"),
    ]);
  });
  test("colours outside the band and the outline #2a2433 are untouched", () => {
    const data = pixels(rgba("#2a2433"), rgba("#123456"));
    swapPalette(data, channelMapping({ channel: "hair", variant: "blonde" }));
    expect([...data]).toEqual([...rgba("#2a2433"), ...rgba("#123456")]);
  });
  test("alpha is kept and transparent pixels are skipped", () => {
    const data = pixels(rgba("#8fb3e0", 128), rgba("#8fb3e0", 0));
    swapPalette(data, channelMapping({ channel: "primary", variant: "red" }));
    expect([...data]).toEqual([...rgba("#f19a92", 128), ...rgba("#8fb3e0", 0)]);
  });
  test("a swap is a single pass: a result colour that is a key colour of another step is not swapped again", () => {
    const mapping = [
      { from: parseHex("#111111"), to: parseHex("#222222") },
      { from: parseHex("#222222"), to: parseHex("#333333") },
    ];
    const data = pixels(rgba("#111111"), rgba("#222222"));
    swapPalette(data, mapping);
    expect([...data]).toEqual([...rgba("#222222"), ...rgba("#333333")]);
  });
  test("iris has a single colour: every step of its band maps to the same result", () => {
    const mapping = recolourMapping([{ channel: "iris", variant: "blue" }]);
    const data = pixels(rgba("#5c4033"));
    swapPalette(data, mapping);
    expect([...data]).toEqual(rgba("#3f6fb5"));
  });
  test("the default variant of a band is the identity", () => {
    expect(changesColours(channelMapping({ channel: "skin", variant: "tone_3" }))).toBe(false);
    expect(changesColours(channelMapping({ channel: "skin", variant: "tone_4" }))).toBe(true);
  });
  test("an unknown variant swaps nothing", () => {
    expect(channelMapping({ channel: "hair", variant: "rainbow" })).toEqual([]);
  });
  test("in the eyes layer the iris wins the colour #5c4033 shared with the hair band", () => {
    const mapping = recolourMapping([
      { channel: "iris", variant: "green" },
      { channel: "hair", variant: "blonde" },
    ]);
    const data = pixels(rgba("#5c4033"), rgba("#7a5a48"), rgba("#2e211d"));
    swapPalette(data, mapping);
    expect([...data]).toEqual([...rgba("#4c8a55"), ...rgba("#f1d68c"), ...rgba("#8f6f34")]);
  });
});
