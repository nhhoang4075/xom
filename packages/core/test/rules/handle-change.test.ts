import { describe, expect, test } from "bun:test";
import { HANDLE_CHANGE_INTERVAL_MS, handleChangeRetryAt } from "#src/rules/handle-change.ts";

describe("handleChangeRetryAt", () => {
  test("does not limit the first post-sign-up handle change", () => {
    expect(handleChangeRetryAt(null, 1_000)).toBeNull();
  });

  test("returns the 30-day retry time until the limit expires", () => {
    const changedAt = Date.parse("2026-12-01T12:00:00.000Z");
    expect(handleChangeRetryAt(changedAt, changedAt + HANDLE_CHANGE_INTERVAL_MS - 1)).toBe(
      changedAt + HANDLE_CHANGE_INTERVAL_MS,
    );
  });

  test("allows a handle change at the 30-day boundary", () => {
    const changedAt = Date.parse("2026-12-01T12:00:00.000Z");
    expect(handleChangeRetryAt(changedAt, changedAt + HANDLE_CHANGE_INTERVAL_MS)).toBeNull();
  });
});
