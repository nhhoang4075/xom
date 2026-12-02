import { describe, expect, test } from "bun:test";
import { cameraBounds } from "#src/camera/camera-bounds.ts";

const MAP = { width: 1920, height: 1120 };
const PAD = 64;

describe("cameraBounds", () => {
  test("when the map fills the view, the bounds are the map plus its margin", () => {
    expect(cameraBounds(MAP, PAD, 1, { width: 800, height: 600 })).toEqual({
      x: -64,
      y: -64,
      width: 2048,
      height: 1248,
    });
  });

  test("when the view is larger than the map in world px, the bounds are the view, centred on the map", () => {
    const view = { width: 1280, height: 800 };
    const bounds = cameraBounds(MAP, PAD, 0.25, view);
    expect([bounds.width, bounds.height]).toEqual([5120, 3200]);
    expect(bounds.x + bounds.width / 2).toBe(MAP.width / 2);
    expect(bounds.y + bounds.height / 2).toBe(MAP.height / 2);
  });

  test("each axis is decided on its own", () => {
    const bounds = cameraBounds(MAP, PAD, 0.5, { width: 1280, height: 400 });
    expect([bounds.width, bounds.height]).toEqual([2560, 1248]);
    expect(bounds.x + bounds.width / 2).toBe(MAP.width / 2);
    expect(bounds.y).toBe(-64);
  });
});
