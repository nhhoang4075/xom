import { describe, expect, test } from "bun:test";
import { lockIndicatorPoints } from "#src/zone/zone-lock-indicator.ts";

describe("zone lock indicator points (spec/12 §6)", () => {
  const points = {
    door: { x: 10, y: 20 },
    label: { x: 30, y: 40 },
  };

  test("every zoom shows one lock at the label anchor for a locked zone; the door has the OPEN/CLSD sign", () => {
    expect(lockIndicatorPoints(true, "near", points)).toEqual([points.label]);
    expect(lockIndicatorPoints(true, "mid", points)).toEqual([points.label]);
    expect(lockIndicatorPoints(true, "far", points)).toEqual([points.label]);
  });

  test("unlocked zones have no lock indicators", () => {
    expect(lockIndicatorPoints(false, "near", points)).toEqual([]);
    expect(lockIndicatorPoints(false, "mid", points)).toEqual([]);
    expect(lockIndicatorPoints(false, "far", points)).toEqual([]);
  });
});
