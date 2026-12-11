import { expect, test } from "bun:test";
import { isGoogleLoginEnabled } from "#src/lib/google-login.ts";

test("Google login is on unless the flag is exactly off", () => {
  expect(isGoogleLoginEnabled(undefined)).toBe(true);
  expect(isGoogleLoginEnabled("")).toBe(true);
  expect(isGoogleLoginEnabled("on")).toBe(true);
  expect(isGoogleLoginEnabled("off")).toBe(false);
});
