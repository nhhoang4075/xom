import { describe, expect, test } from "bun:test";
import { RADIO_FRAME_MS, RADIO_MUSIC_FRAMES, radioFrame } from "#src/scene/radio-frames.ts";

describe("radioFrame", () => {
  test("a silent radio shows the off frame", () => {
    expect(radioFrame(false, 0)).toBe(0);
    expect(radioFrame(false, 12345)).toBe(0);
  });

  test("a playing radio loops the 8 music frames at 8 frames per second", () => {
    expect(RADIO_FRAME_MS).toBe(125);
    expect(radioFrame(true, 0)).toBe(1);
    expect(radioFrame(true, 124)).toBe(1);
    expect(radioFrame(true, 125)).toBe(2);
    expect(radioFrame(true, 7 * 125)).toBe(RADIO_MUSIC_FRAMES);
    expect(radioFrame(true, 8 * 125)).toBe(1);
  });
});
