import { describe, expect, test } from "bun:test";
import { HOVER_RADIUS_PX, hoveredTarget } from "#src/avatar/hover.ts";

describe("hoveredTarget", () => {
  const targets = [
    { id: 1, x: 100, y: 100 },
    { id: 2, x: 130, y: 100 },
  ];

  test("no pointer, no hover", () => {
    expect(hoveredTarget(null, targets, 1)).toBeNull();
  });

  test("the reach is 16 screen pixels: 16 world px at zoom 1, 64 world px at zoom 0.25", () => {
    expect(HOVER_RADIUS_PX).toBe(16);
    expect(hoveredTarget({ x: 116, y: 100 }, [targets[0] as (typeof targets)[number]], 1)).toBe(1);
    expect(hoveredTarget({ x: 117, y: 100 }, [targets[0] as (typeof targets)[number]], 1)).toBeNull();
    expect(hoveredTarget({ x: 164, y: 100 }, [targets[0] as (typeof targets)[number]], 0.25)).toBe(1);
    expect(hoveredTarget({ x: 165, y: 100 }, [targets[0] as (typeof targets)[number]], 0.25)).toBeNull();
  });

  test("the nearest target wins when two are in reach", () => {
    expect(hoveredTarget({ x: 120, y: 100 }, targets, 0.25)).toBe(2);
    expect(hoveredTarget({ x: 110, y: 100 }, targets, 0.25)).toBe(1);
  });
});
