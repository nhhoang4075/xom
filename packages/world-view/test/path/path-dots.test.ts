import { describe, expect, test } from "bun:test";
import { pathDots } from "#src/path/path-dots.ts";

describe("pathDots", () => {
  test("starts at the destination and keeps the spacing across corners", () => {
    const dots = pathDots(
      [
        { x: 0, y: 0 },
        { x: 20, y: 0 },
        { x: 20, y: 20 },
      ],
      16,
    );
    expect(dots).toEqual([
      { x: 20, y: 20 },
      { x: 20, y: 4 },
      { x: 8, y: 0 },
    ]);
  });

  test("no route gives no dots", () => {
    expect(pathDots([])).toEqual([]);
  });
});
