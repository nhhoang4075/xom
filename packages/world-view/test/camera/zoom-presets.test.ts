import { describe, expect, test } from "bun:test";
import { zoomLevel } from "#src/camera/zoom.ts";
import { fitZoom, stepStop, ZOOM_PRESETS, zoomStops } from "#src/camera/zoom-presets.ts";

describe("zoom presets (spec/12 §3.1)", () => {
  test("the fixed presets are 2, 1.5, 1, 0.75, 0.625, 0.5", () => {
    expect([...ZOOM_PRESETS]).toEqual([2, 1.5, 1, 0.75, 0.625, 0.5]);
  });

  test("2, 1.5, 1 and 0.75 are near; 0.625 and 0.5 are mid", () => {
    expect(ZOOM_PRESETS.map((z) => zoomLevel(z))).toEqual(["near", "near", "near", "near", "mid", "mid"]);
  });

  test("pixels per tile of each preset: 64, 48, 32, 24, 20, 16", () => {
    expect(ZOOM_PRESETS.map((z) => z * 32)).toEqual([64, 48, 32, 24, 20, 16]);
  });
});

describe("fitZoom", () => {
  test("is the largest zoom at which the whole map fits the viewport", () => {
    expect(fitZoom({ width: 960, height: 1000 }, { width: 1920, height: 1120 })).toBe(0.5);
    expect(fitZoom({ width: 3000, height: 560 }, { width: 1920, height: 1120 })).toBe(0.5);
  });
});

describe("zoomStops", () => {
  test("adds the fit zoom in its place among the presets", () => {
    const stops = zoomStops(0.9);
    expect(stops.map((s) => s.zoom)).toEqual([2, 1.5, 1, 0.9, 0.75, 0.625, 0.5]);
    expect(stops.filter((s) => s.fit).map((s) => s.zoom)).toEqual([0.9]);
  });

  test("a fit zoom below the minimum zoom 0.5 adds nothing", () => {
    expect(zoomStops(0.195).some((s) => s.fit)).toBe(false);
    expect(zoomStops(0.195).at(-1)).toEqual({ zoom: 0.5, fit: false });
  });

  test("a fit zoom within 1% of a preset is that preset, and a useless fit adds nothing", () => {
    expect(zoomStops(0.5).some((s) => s.fit)).toBe(false);
    expect(zoomStops(0.502).some((s) => s.fit)).toBe(false);
    expect(zoomStops(0).some((s) => s.fit)).toBe(false);
    expect(zoomStops(Number.NaN).some((s) => s.fit)).toBe(false);
  });
});

describe("stepStop", () => {
  const stops = zoomStops(0.1);
  const last = { zoom: 0.5, fit: false };

  test("in moves to the next larger preset, out to the next smaller one", () => {
    expect(stepStop(stops, 1, "in").zoom).toBe(1.5);
    expect(stepStop(stops, 1, "out").zoom).toBe(0.75);
    expect(stepStop(stops, 0.75, "out").zoom).toBe(0.625);
  });

  test("never leaves the list", () => {
    expect(stepStop(stops, 2, "in").zoom).toBe(2);
    expect(stepStop(stops, 0.5, "out")).toEqual(last);
    expect(stepStop(stops, 0.25, "out")).toEqual(last);
  });

  test("a zoom between presets steps from the nearest one", () => {
    expect(stepStop(stops, 0.9, "out").zoom).toBe(0.75);
    expect(stepStop(stops, 0.9, "in").zoom).toBe(1.5);
  });
});
