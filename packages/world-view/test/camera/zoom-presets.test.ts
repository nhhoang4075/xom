import { describe, expect, test } from "bun:test";
import { zoomLevel } from "#src/camera/zoom.ts";
import { MIN_ZOOM, stepStop, ZOOM_PRESETS, ZOOM_STOPS } from "#src/camera/zoom-presets.ts";

describe("zoom presets (spec/12 §3.1)", () => {
  test("the presets are 2 and 1: whole ratios of the 32 px art, so pixels stay sharp", () => {
    expect([...ZOOM_PRESETS]).toEqual([2, 1]);
    expect(MIN_ZOOM).toBe(1);
  });

  test("both are near", () => {
    expect(ZOOM_PRESETS.map((z) => zoomLevel(z))).toEqual(["near", "near"]);
  });

  test("pixels per tile of each preset: 64, 32", () => {
    expect(ZOOM_PRESETS.map((z) => z * 32)).toEqual([64, 32]);
  });
});

describe("stepStop", () => {
  test("in moves to 2, out to 1", () => {
    expect(stepStop(ZOOM_STOPS, 1, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 2, "out").zoom).toBe(1);
  });

  test("never leaves the list", () => {
    expect(stepStop(ZOOM_STOPS, 2, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 1, "out").zoom).toBe(1);
  });

  test("a zoom between presets steps from the nearest one", () => {
    expect(stepStop(ZOOM_STOPS, 1.2, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 1.8, "out").zoom).toBe(1);
  });
});
