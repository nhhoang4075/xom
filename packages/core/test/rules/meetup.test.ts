import { expect, test } from "bun:test";
import {
  isAttendee,
  isOnTime,
  meetupStatus,
  overlaps,
  reminderAt,
  validDuration,
} from "#src/rules/meetup.ts";

const M = 60_000;
const m = { startsAt: 100 * M, endsAt: 160 * M, cancelledAt: null };

test("meetup status", () => {
  expect(meetupStatus(m, 99 * M)).toBe("upcoming");
  expect(meetupStatus(m, 100 * M)).toBe("live");
  expect(meetupStatus(m, 160 * M)).toBe("ended");
  expect(meetupStatus({ ...m, cancelledAt: 1 }, 120 * M)).toBe("cancelled");
});
test("10-minute reminder, duration, overlapping times", () => {
  expect(reminderAt(100 * M)).toBe(90 * M);
  expect(validDuration(0, 4 * M)).toBe(false);
  expect(validDuration(0, 5 * M)).toBe(true);
  expect(validDuration(0, 12 * 60 * M + 1)).toBe(false);
  expect(overlaps(m, { startsAt: 160 * M, endsAt: 200 * M })).toBe(false);
  expect(overlaps(m, { startsAt: 159 * M, endsAt: 200 * M })).toBe(true);
});
test("attendance and on time", () => {
  expect(isAttendee(10 * M, 0, 60 * M)).toBe(true);
  expect(isAttendee(10 * M - 1, 0, 60 * M)).toBe(false);
  expect(isAttendee(5 * M, 0, 10 * M)).toBe(true);
  expect(isOnTime(90 * M, 100 * M, true)).toBe(true);
  expect(isOnTime(105 * M, 100 * M, true)).toBe(true);
  expect(isOnTime(105 * M + 1, 100 * M, true)).toBe(false);
  expect(isOnTime(100 * M, 100 * M, false)).toBe(false);
  expect(isOnTime(null, 100 * M, true)).toBe(false);
});
