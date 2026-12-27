import { expect, test } from "bun:test";
import { joinRequestRetryAfterMs } from "#src/rules/join-request.ts";

const HOUR = 60 * 60 * 1000;
const rejectedAt = Date.parse("2026-12-27T00:00:00Z");

test("a rejected person waits 24 hours from the rejection (spec/05 JoinRequest)", () => {
  expect(joinRequestRetryAfterMs(rejectedAt, rejectedAt)).toBe(24 * HOUR);
  expect(joinRequestRetryAfterMs(rejectedAt, rejectedAt + 23 * HOUR)).toBe(HOUR);
  expect(joinRequestRetryAfterMs(rejectedAt, rejectedAt + 24 * HOUR - 1)).toBe(1);
  expect(joinRequestRetryAfterMs(rejectedAt, rejectedAt + 24 * HOUR)).toBe(0);
  expect(joinRequestRetryAfterMs(rejectedAt, rejectedAt + 48 * HOUR)).toBe(0);
});
