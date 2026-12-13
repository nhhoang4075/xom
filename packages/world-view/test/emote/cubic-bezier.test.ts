import { describe, expect, test } from "bun:test";
import { cubicBezier } from "#src/emote/cubic-bezier.ts";

describe("cubicBezier", () => {
  test("keeps the end points", () => {
    const spring = cubicBezier(0.34, 1.56, 0.64, 1);
    expect(spring(0)).toBe(0);
    expect(spring(1)).toBe(1);
  });
  test("a linear curve is the identity", () => {
    const linear = cubicBezier(0, 0, 1, 1);
    expect(linear(0.5)).toBeCloseTo(0.5, 4);
    expect(linear(0.25)).toBeCloseTo(0.25, 4);
  });
  test("the spring curve overshoots 1", () => {
    const spring = cubicBezier(0.34, 1.56, 0.64, 1);
    const samples = Array.from({ length: 101 }, (_, i) => spring(i / 100));
    expect(Math.max(...samples)).toBeGreaterThan(1);
  });
});
