import { expect, test } from "bun:test";
import {
  canScheduleReminder,
  getsMeetupReminder,
  isAttendee,
  isOnTime,
  isReminderDue,
  meetupStatus,
  minutesUntilStart,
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
test("a reminder is due from 30 seconds early until the start", () => {
  const S = 1000;
  expect(isReminderDue(100 * M, 90 * M - 31 * S)).toBe(false);
  expect(isReminderDue(100 * M, 90 * M - 30 * S)).toBe(true);
  expect(isReminderDue(100 * M, 100 * M - 1)).toBe(true);
  expect(isReminderDue(100 * M, 100 * M)).toBe(false);
  expect(canScheduleReminder(100 * M, 90 * M + 30 * S)).toBe(true);
  expect(canScheduleReminder(100 * M, 90 * M + 31 * S)).toBe(false);
  expect(minutesUntilStart(100 * M, 90 * M + 5 * S)).toBe(10);
  expect(minutesUntilStart(100 * M, 100 * M - S)).toBe(1);
});
test("reminders go to yes, maybe and invitees without an answer", () => {
  expect(getsMeetupReminder({ answer: "yes", invited: false })).toBe(true);
  expect(getsMeetupReminder({ answer: "maybe", invited: false })).toBe(true);
  expect(getsMeetupReminder({ answer: null, invited: true })).toBe(true);
  expect(getsMeetupReminder({ answer: "no", invited: true })).toBe(false);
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
