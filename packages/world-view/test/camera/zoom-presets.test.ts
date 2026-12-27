import { describe, expect, test } from "bun:test";
import { zoomLevel } from "#src/camera/zoom.ts";
import { MIN_ZOOM, stepStop, ZOOM_PRESETS, ZOOM_STOPS } from "#src/camera/zoom-presets.ts";

describe("zoom presets (spec/12 §3.1)", () => {
  test("all three map detail levels can be reached", () => {
    expect([...new Set(ZOOM_PRESETS.map((z) => zoomLevel(z)))]).toEqual(["near", "mid", "far"]);
    expect(MIN_ZOOM).toBe(0.25);
  });

  test("existing near stops remain, followed by mid and overview stops", () => {
    expect([...ZOOM_PRESETS]).toEqual([2, 1, 0.5, 0.25]);
    expect(ZOOM_PRESETS.map((z) => zoomLevel(z))).toEqual(["near", "near", "mid", "far"]);
  });

  test("each preset is an even scale of the 32 px tile art", () => {
    expect(ZOOM_PRESETS.map((z) => z * 32)).toEqual([64, 32, 16, 8]);
  });
});

describe("stepStop", () => {
  test("steps between near, mid and overview while keeping the existing near stops", () => {
    expect(stepStop(ZOOM_STOPS, 1, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 2, "out").zoom).toBe(1);
    expect(stepStop(ZOOM_STOPS, 1, "out").zoom).toBe(0.5);
    expect(stepStop(ZOOM_STOPS, 0.5, "out").zoom).toBe(0.25);
    expect(stepStop(ZOOM_STOPS, 0.25, "in").zoom).toBe(0.5);
  });

  test("never leaves the list", () => {
    expect(stepStop(ZOOM_STOPS, 2, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 0.25, "out").zoom).toBe(0.25);
  });

  test("a zoom between presets steps from the nearest one", () => {
    expect(stepStop(ZOOM_STOPS, 1.2, "in").zoom).toBe(2);
    expect(stepStop(ZOOM_STOPS, 1.8, "out").zoom).toBe(1);
  });
});
