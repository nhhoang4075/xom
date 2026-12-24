import { describe, expect, test } from "bun:test";
import {
  FOCUS_ICON_ABOVE_NAME_PX,
  FOCUS_ICON_ABOVE_REC_PX,
  FOCUS_ICON_LIFT_PX,
  focusIconLift,
  focusIconVisible,
} from "#src/avatar/focus-icon.ts";

describe("focusing icon above the head (F-WLD-04, F-FOC-01)", () => {
  test("shows for the focusing activity at near and mid, whatever the presence state in the xóm", () => {
    for (const level of ["near", "mid"] as const)
      for (const presence of ["online", "away", "busy"])
        expect(focusIconVisible(level, presence, "focusing")).toBe(true);
  });

  test("shows for no other activity, so a hidden focusing status draws nothing", () => {
    expect(focusIconVisible("near", "online", null)).toBe(false);
    expect(focusIconVisible("near", "online", "in_meetup")).toBe(false);
    expect(focusIconVisible("near", "online", "sharing_screen")).toBe(false);
  });

  test("is left out for offline people and at far zoom, where the avatar is a dot", () => {
    expect(focusIconVisible("near", "offline", "focusing")).toBe(false);
    expect(focusIconVisible("far", "online", "focusing")).toBe(false);
  });

  test("stacks above the name and the REC badge when they are shown", () => {
    expect(focusIconLift(false, false)).toBe(FOCUS_ICON_LIFT_PX);
    expect(focusIconLift(true, false)).toBe(FOCUS_ICON_ABOVE_NAME_PX);
    expect(focusIconLift(true, true)).toBe(FOCUS_ICON_ABOVE_REC_PX);
    expect(focusIconLift(false, true)).toBe(FOCUS_ICON_ABOVE_REC_PX);
  });
});
