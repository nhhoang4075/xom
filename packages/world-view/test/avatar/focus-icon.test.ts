import { describe, expect, test } from "bun:test";
import { focusIconVisible } from "#src/avatar/focus-icon.ts";

describe("focusing icon in the name tag (F-WLD-04, F-FOC-01)", () => {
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
});
