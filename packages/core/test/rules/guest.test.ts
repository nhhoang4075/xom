import { expect, test } from "bun:test";
import { GUEST_ACCOUNT_TTL_MS, guestExpirationAt, isGuestExpired } from "@xom/core/rules";

const createdAt = new Date("2026-12-27T12:00:00.000Z");

test("guest expiration is an absolute 24 hours from creation", () => {
  expect(GUEST_ACCOUNT_TTL_MS).toBe(24 * 60 * 60 * 1000);
  expect(guestExpirationAt(createdAt)).toEqual(new Date("2026-12-28T12:00:00.000Z"));
});

test("a guest expires at the stored deadline regardless of activity", () => {
  const expiresAt = guestExpirationAt(createdAt);
  expect(isGuestExpired(expiresAt, new Date(expiresAt.getTime() - 1))).toBe(false);
  expect(isGuestExpired(expiresAt, expiresAt)).toBe(true);
  expect(isGuestExpired(null, expiresAt)).toBe(false);
});
