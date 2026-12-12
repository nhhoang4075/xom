import { describe, expect, test } from "bun:test";
import { UNSTUCK_COOLDOWN_MS, unstuckRetryAfterMs } from "#src/rules/unstuck.ts";

describe("unstuck cooldown", () => {
  test("allows the first request and the exact cooldown boundary", () => {
    expect(unstuckRetryAfterMs(undefined, 1_000)).toBe(0);
    expect(unstuckRetryAfterMs(1_000, 1_000 + UNSTUCK_COOLDOWN_MS)).toBe(0);
  });

  test("returns the remaining delay before another request", () => {
    expect(unstuckRetryAfterMs(1_000, 1_001)).toBe(UNSTUCK_COOLDOWN_MS - 1);
  });
});
