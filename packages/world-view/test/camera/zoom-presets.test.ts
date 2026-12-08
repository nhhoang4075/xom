import { describe, expect, test } from "bun:test";
import { zoomLevel } from "#src/camera/zoom.ts";
import { stepStop, ZOOM_PRESETS, ZOOM_STOPS } from "#src/camera/zoom-presets.ts";

describe("zoom presets (spec/12 §3.1)", () => {
  test("the presets are 2, 1, 0.5: whole ratios of the 32 px art, so pixels stay sharp", () => {
    expect([...ZOOM_PRESETS]).toEqual([2, 1, 0.5]);
  });

  test("2 and 1 are near; 0.5 is mid", () => {
    expect(ZOOM_PRESETS.map((z) => zoomLevel(z))).toEqual(["near", "near", "mid"]);
  });

  test("pixels per tile of each preset: 64, 32, 16", () => {
    expect(ZOOM_PRESETS.map((z) => z * 32)).toEqual([64, 32, 16]);
  });
});

describe("stepStop", () => {
  test("in moves to the next larger preset, out to the next smaller one", () => {
    expect(stepStop(ZOOM_STOPS, 1, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 1, "out").zoom).toBe(0.5);
  });

  test("never leaves the list", () => {
    expect(stepStop(ZOOM_STOPS, 2, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 0.5, "out").zoom).toBe(0.5);
    expect(stepStop(ZOOM_STOPS, 0.25, "out").zoom).toBe(0.5);
  });

  test("a zoom between presets steps from the nearest one", () => {
    expect(stepStop(ZOOM_STOPS, 0.8, "out").zoom).toBe(0.5);
    expect(stepStop(ZOOM_STOPS, 0.8, "in").zoom).toBe(2);
  });
});
