import { describe, expect, test } from "bun:test";
import { DIRS } from "@xom/protocol";
import {
  ANIMATION_REFS,
  ANIMATIONS,
  animationFrames,
  animationKey,
  animationRow,
  MIRRORED_ROWS,
} from "#src/look/animations.ts";
import {
  FRAME_HEIGHT,
  FRAME_WIDTH,
  frameIndex,
  SHEET_COLUMNS,
  SHEET_HEIGHT,
  SHEET_ROWS,
  SHEET_WIDTH,
  SOURCE_SHEET_HEIGHT,
  SOURCE_SHEET_WIDTH,
} from "#src/look/sheet-layout.ts";

describe("sheet layout (spec/13 §1, §3)", () => {
  test("6 columns x 13 rows of 32 x 64 frames make a 192 x 832 sheet; the 2x source is 96 x 416", () => {
    expect([SHEET_COLUMNS, SHEET_ROWS]).toEqual([6, 13]);
    expect([FRAME_WIDTH, FRAME_HEIGHT]).toEqual([32, 64]);
    expect([SHEET_WIDTH, SHEET_HEIGHT]).toEqual([192, 832]);
    expect([SOURCE_SHEET_WIDTH, SOURCE_SHEET_HEIGHT]).toEqual([96, 416]);
  });
  test("frame index is row * 6 + column", () => {
    expect(frameIndex(0, 0)).toBe(0);
    expect(frameIndex(4, 0)).toBe(24);
    expect(frameIndex(12, 3)).toBe(75);
  });
});

describe("animations (spec/13 §2)", () => {
  test("directions are down, left, right, up in this order", () => {
    expect([...DIRS]).toEqual(["down", "left", "right", "up"]);
  });
  test("idle: 4 frames at 4 fps, looping", () => {
    expect(ANIMATIONS.idle).toMatchObject({ frames: 4, fps: 4, loop: true });
  });
  test("walk: 6 frames at 10 fps, looping", () => {
    expect(ANIMATIONS.walk).toMatchObject({ frames: 6, fps: 10, loop: true });
  });
  test("sit: 2 frames at 2 fps, looping", () => {
    expect(ANIMATIONS.sit).toMatchObject({ frames: 2, fps: 2, loop: true });
  });
  test("wave: 4 frames at 8 fps, once, facing down only", () => {
    expect(ANIMATIONS.wave).toMatchObject({ frames: 4, fps: 8, loop: false });
    expect([...ANIMATIONS.wave.directions]).toEqual(["down"]);
  });
  test("rows follow the table of spec/13 §3", () => {
    expect(DIRS.map((d) => animationRow("idle", d))).toEqual([0, 1, 2, 3]);
    expect(DIRS.map((d) => animationRow("walk", d))).toEqual([4, 5, 6, 7]);
    expect(DIRS.map((d) => animationRow("sit", d))).toEqual([8, 9, 10, 11]);
    expect(animationRow("wave", "down")).toBe(12);
  });
  test("a wave has no row for another direction", () => {
    expect(() => animationRow("wave", "left")).toThrow();
  });
  test("walk-left uses frames of row 5: 30 to 35", () => {
    expect(animationFrames("walk", "left")).toEqual([30, 31, 32, 33, 34, 35]);
    expect(animationFrames("idle", "up")).toEqual([18, 19, 20, 21]);
    expect(animationFrames("wave", "down")).toEqual([72, 73, 74, 75]);
  });
  test("13 animations are registered per look, keyed lookKey:name-direction", () => {
    expect(ANIMATION_REFS).toHaveLength(13);
    expect(animationKey("look:0a1b2c3d", "walk", "down")).toBe("look:0a1b2c3d:walk-down");
  });
  test("the left rows of idle, walk and sit are mirrored into the right rows", () => {
    expect(MIRRORED_ROWS).toEqual([
      [1, 2],
      [5, 6],
      [9, 10],
    ]);
  });
});
