import { describe, expect, test } from "bun:test";
import { lockIndicatorPoints } from "#src/zone/zone-lock-indicator.ts";

describe("zone lock indicator points (spec/12 §6)", () => {
  const points = {
    door: { x: 10, y: 20 },
    label: { x: 30, y: 40 },
  };

  test("near shows a lock at the door and label anchors for a locked zone", () => {
    expect(lockIndicatorPoints(true, "near", points)).toEqual([points.door, points.label]);
  });

  test("mid and overview show a lock at the label anchor", () => {
    expect(lockIndicatorPoints(true, "mid", points)).toEqual([points.label]);
    expect(lockIndicatorPoints(true, "far", points)).toEqual([points.label]);
  });

  test("unlocked zones have no lock indicators", () => {
    expect(lockIndicatorPoints(false, "near", points)).toEqual([]);
    expect(lockIndicatorPoints(false, "mid", points)).toEqual([]);
    expect(lockIndicatorPoints(false, "far", points)).toEqual([]);
  });

  test("a zone without a separate door point gets one near indicator", () => {
    const labelOnly = { door: points.label, label: points.label };
    expect(lockIndicatorPoints(true, "near", labelOnly)).toEqual([points.label]);
  });
});
