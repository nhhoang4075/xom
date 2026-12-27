import { expect, test } from "bun:test";
import { avatarAlpha, DIMMED_ALPHA } from "#src/avatar/avatar-alpha.ts";

test("a dimmed avatar stays faint through its fade in", () => {
  expect(avatarAlpha(1, false)).toBe(1);
  expect(avatarAlpha(0.5, false)).toBe(0.5);
  expect(avatarAlpha(1, true)).toBe(DIMMED_ALPHA);
  expect(avatarAlpha(0.5, true)).toBe(0.5 * DIMMED_ALPHA);
});
