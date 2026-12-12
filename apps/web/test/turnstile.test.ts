import { expect, test } from "bun:test";
import { getTurnstileSiteKey, resolveHumanCheckToken } from "#src/lib/turnstile.ts";

test("Turnstile site key is absent when its public value is empty", () => {
  expect(getTurnstileSiteKey(undefined)).toBeNull();
  expect(getTurnstileSiteKey("")).toBeNull();
  expect(getTurnstileSiteKey("  ")).toBeNull();
});

test("Turnstile site key is trimmed", () => {
  expect(getTurnstileSiteKey(" site-key ")).toBe("site-key");
});

test("email sign-in uses the development token without a site key", () => {
  expect(resolveHumanCheckToken(null, null)).toBe("dev");
  expect(resolveHumanCheckToken(null, "unused-token")).toBe("dev");
});

test("email sign-in requires a widget token when a site key exists", () => {
  expect(resolveHumanCheckToken("site-key", null)).toBeNull();
  expect(resolveHumanCheckToken("site-key", "  ")).toBeNull();
  expect(resolveHumanCheckToken("site-key", " widget-token ")).toBe("widget-token");
});
