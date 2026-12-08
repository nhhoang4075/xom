import { describe, expect, test } from "bun:test";
import { CLOSE_IN_MS, markerFrame, PULSE_PERIOD_MS } from "#src/path/destination-marker.ts";

describe("destination marker", () => {
  test("the corners of a new destination close in and appear, then pulse", () => {
    const start = markerFrame(0, false);
    const settled = markerFrame(CLOSE_IN_MS, false);
    expect(start.alpha).toBe(0);
    expect(start.halfSize).toBeGreaterThan(settled.halfSize);
    expect(settled.alpha).toBe(1);
    expect(markerFrame(CLOSE_IN_MS + PULSE_PERIOD_MS / 4, false).halfSize).toBeGreaterThan(settled.halfSize);
  });

  test("reduced motion keeps a still marker", () => {
    expect(markerFrame(0, true)).toEqual(markerFrame(PULSE_PERIOD_MS / 4, true));
    expect(markerFrame(0, true).alpha).toBe(1);
  });
});
