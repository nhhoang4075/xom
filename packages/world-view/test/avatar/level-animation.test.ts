import { describe, expect, test } from "bun:test";
import {
  avatarAnimationKey,
  MID_WALK_COLUMNS,
  MID_WALK_FPS,
  reducedWalkFrames,
  reducedWalkKey,
} from "#src/avatar/level-animation.ts";

describe("walk animation by zoom level (spec/13 §2: at mid only walk frames 1 and 4 play)", () => {
  test("the reduced walk is columns 0 and 3 of the walk row of the direction (row 4 + direction)", () => {
    expect(MID_WALK_COLUMNS).toEqual([0, 3]);
    expect(reducedWalkFrames("down")).toEqual([4 * 6 + 0, 4 * 6 + 3]);
    expect(reducedWalkFrames("left")).toEqual([5 * 6 + 0, 5 * 6 + 3]);
    expect(reducedWalkFrames("right")).toEqual([6 * 6 + 0, 6 * 6 + 3]);
    expect(reducedWalkFrames("up")).toEqual([7 * 6 + 0, 7 * 6 + 3]);
  });

  test("the two frames keep the 0.6 s stride of the 6 frames at 10 frames per second", () => {
    expect(MID_WALK_FPS).toBeCloseTo(2 / 0.6, 10);
  });

  test("near and far walk with the full animation, mid with the reduced one, idle is the same everywhere", () => {
    expect(avatarAnimationKey("look:ab", "near", true, "up")).toBe("look:ab:walk-up");
    expect(avatarAnimationKey("look:ab", "far", true, "up")).toBe("look:ab:walk-up");
    expect(avatarAnimationKey("look:ab", "mid", true, "up")).toBe(reducedWalkKey("look:ab", "up"));
    expect(reducedWalkKey("look:ab", "up")).not.toBe("look:ab:walk-up");
    for (const level of ["near", "mid", "far"] as const)
      expect(avatarAnimationKey("look:ab", level, false, "down")).toBe("look:ab:idle-down");
  });
});
