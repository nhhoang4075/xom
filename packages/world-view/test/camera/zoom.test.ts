import { describe, expect, test } from "bun:test";
import { defaultZoom, indicatorScale, zoomLevel } from "#src/camera/zoom.ts";

describe("defaultZoom", () => {
  test("is 1 (32 px per tile) on every screen size", () => {
    expect(defaultZoom()).toBe(1);
  });
});

describe("indicatorScale", () => {
  test("is the inverse of the zoom", () => {
    expect(indicatorScale(1)).toBe(1);
    expect(indicatorScale(0.5)).toBe(2);
    expect(indicatorScale(2) * 2).toBe(1);
  });
});

describe("zoomLevel (spec/12 §1.1: near from 24 px per tile, mid 16 to 24, far under 16)", () => {
  test("zoom 1 is 32 px per tile: near; 0.75 is exactly 24 px: still near", () => {
    expect(zoomLevel(1)).toBe("near");
    expect(zoomLevel(0.75)).toBe("near");
  });
  test("between 16 and 24 px per tile is mid", () => {
    expect(zoomLevel(0.74)).toBe("mid");
    expect(zoomLevel(0.5)).toBe("mid");
  });
  test("under 16 px per tile is far", () => {
    expect(zoomLevel(0.49)).toBe("far");
    expect(zoomLevel(0.25)).toBe("far");
  });
});
