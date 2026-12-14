import { describe, expect, test } from "bun:test";
import { EMOTE_MID_SCALE, emoteFrame } from "#src/emote/emote-frame.ts";

describe("emoteFrame", () => {
  test("is visible for 3 seconds at near zoom at full size once scaled in", () => {
    expect(emoteFrame(1000, "near", false)).toEqual({ visible: true, scale: 1 });
    expect(emoteFrame(2999, "near", false).visible).toBe(true);
  });
  test("is hidden from 3000 ms on and before it starts", () => {
    expect(emoteFrame(3000, "near", false).visible).toBe(false);
    expect(emoteFrame(-1, "near", false).visible).toBe(false);
  });
  test("is hidden at far zoom", () => {
    expect(emoteFrame(100, "far", false).visible).toBe(false);
    expect(emoteFrame(100, "far", true).visible).toBe(false);
  });
  test("is smaller at mid zoom", () => {
    expect(emoteFrame(1000, "mid", true)).toEqual({ visible: true, scale: EMOTE_MID_SCALE });
    expect(EMOTE_MID_SCALE).toBeLessThan(1);
  });
  test("scales in with the spring ease over 250 ms", () => {
    expect(emoteFrame(0, "near", false).scale).toBe(0);
    expect(emoteFrame(250, "near", false).scale).toBe(1);
    expect(emoteFrame(125, "near", false).scale).toBeGreaterThan(0);
    expect(emoteFrame(125, "near", false).scale).toBeGreaterThan(1);
  });
  test("reduced motion shows the full size at once", () => {
    expect(emoteFrame(0, "near", true)).toEqual({ visible: true, scale: 1 });
    expect(emoteFrame(2999, "mid", true)).toEqual({ visible: true, scale: EMOTE_MID_SCALE });
  });
});
