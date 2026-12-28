import { expect, test } from "bun:test";
import {
  applyExceptions,
  canScheduleReminder,
  expandOccurrences,
  getsMeetupReminder,
  hasOverlap,
  isAttendee,
  isOnTime,
  isReminderDue,
  meetupStatus,
  minutesUntilStart,
  overlaps,
  reminderAt,
  validDuration,
  validRepeat,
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

const HOUR = 60 * M;
const VN = "Asia/Ho_Chi_Minh";
const BERLIN = "Europe/Berlin";
const series = (start: string, rrule: string | null, timeZone = VN) =>
  expandOccurrences({
    startsAt: Date.parse(start),
    endsAt: Date.parse(start) + HOUR,
    rrule,
    timeZone,
  });
const dates = (start: string, rrule: string | null, timeZone = VN) =>
  series(start, rrule, timeZone).map((o) => o.occurrence);
const starts = (start: string, rrule: string, timeZone = VN) =>
  series(start, rrule, timeZone).map((o) => new Date(o.startsAt).toISOString());

test("a series has at most 52 occurrences", () => {
  expect(dates("2026-12-07T02:00:00Z", null)).toEqual(["2026-12-07"]);
  for (const rule of ["FREQ=DAILY", "FREQ=WEEKLY", "FREQ=WEEKLY;BYDAY=MO,WE", "FREQ=MONTHLY"]) {
    expect(dates("2026-12-07T02:00:00Z", rule)).toHaveLength(52);
  }
  expect(dates("2026-12-07T02:00:00Z", "FREQ=DAILY").at(-1)).toBe("2027-01-27");
});
test("daily, weekly by weekday and monthly", () => {
  expect(dates("2026-12-07T02:00:00Z", "FREQ=DAILY;COUNT=3")).toEqual([
    "2026-12-07",
    "2026-12-08",
    "2026-12-09",
  ]);
  expect(dates("2026-12-09T02:00:00Z", "FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4")).toEqual([
    "2026-12-09",
    "2026-12-14",
    "2026-12-16",
    "2026-12-21",
  ]);
  expect(dates("2026-12-31T02:00:00Z", "FREQ=MONTHLY;COUNT=4")).toEqual([
    "2026-12-31",
    "2027-01-31",
    "2027-03-31",
    "2027-05-31",
  ]);
  expect(dates("2026-12-07T02:00:00Z", "FREQ=DAILY;UNTIL=20261209T020000Z")).toHaveLength(3);
});
test("days follow the time zone of the event", () => {
  expect(dates("2026-12-06T18:00:00Z", "FREQ=WEEKLY;BYDAY=MO;COUNT=2")).toEqual(["2026-12-07", "2026-12-14"]);
  expect(
    validRepeat({
      startsAt: Date.parse("2026-12-06T18:00:00Z"),
      rrule: "FREQ=WEEKLY;BYDAY=SU",
      timeZone: VN,
    }),
  ).toBe(false);
});
test("the wall-clock start is kept across daylight saving", () => {
  expect(starts("2027-03-27T08:00:00Z", "FREQ=DAILY;COUNT=3", BERLIN)).toEqual([
    "2027-03-27T08:00:00.000Z",
    "2027-03-28T07:00:00.000Z",
    "2027-03-29T07:00:00.000Z",
  ]);
  expect(starts("2027-03-27T01:30:00Z", "FREQ=DAILY;COUNT=3", BERLIN)).toEqual([
    "2027-03-27T01:30:00.000Z",
    "2027-03-28T01:30:00.000Z",
    "2027-03-29T00:30:00.000Z",
  ]);
  expect(starts("2027-10-30T00:30:00Z", "FREQ=DAILY;COUNT=3", BERLIN)).toEqual([
    "2027-10-30T00:30:00.000Z",
    "2027-10-31T00:30:00.000Z",
    "2027-11-01T01:30:00.000Z",
  ]);
  for (const o of series("2027-03-27T01:30:00Z", "FREQ=DAILY;COUNT=3", BERLIN)) {
    expect(o.endsAt - o.startsAt).toBe(HOUR);
  }
});
test("unsupported repeat rules are invalid", () => {
  const valid = (rrule: string) =>
    validRepeat({ startsAt: Date.parse("2026-12-07T02:00:00Z"), rrule, timeZone: VN });
  for (const rule of ["FREQ=DAILY", "FREQ=WEEKLY;BYDAY=MO,FR", "FREQ=MONTHLY;COUNT=52"]) {
    expect(valid(rule)).toBe(true);
  }
  for (const rule of [
    "",
    "FREQ=YEARLY",
    "FREQ=DAILY;INTERVAL=2",
    "FREQ=DAILY;BYDAY=MO",
    "FREQ=WEEKLY;BYDAY=TU",
    "FREQ=WEEKLY;BYDAY=MO,MO",
    "FREQ=WEEKLY;BYDAY=XX",
    "FREQ=DAILY;COUNT=53",
    "FREQ=DAILY;COUNT=0",
    "FREQ=DAILY;UNTIL=20261206T020000Z",
    "FREQ=DAILY;UNTIL=20270231T020000Z",
    "FREQ=DAILY;COUNT=2;UNTIL=20270101T020000Z",
    "FREQ=DAILY;FREQ=WEEKLY",
  ]) {
    expect(valid(rule)).toBe(false);
  }
});
test("an exception changes only its own occurrence and keeps its date as the key", () => {
  const root = {
    title: "Họp",
    description: "",
    kind: "meeting",
    zoneId: "a",
    reserveZone: true,
    createNotes: true,
  } as const;
  const [first, second, third] = series("2026-12-07T02:00:00Z", "FREQ=DAILY;COUNT=3");
  const moved = { startsAt: second!.startsAt + 5 * HOUR, endsAt: second!.endsAt + 5 * HOUR };
  expect(
    applyExceptions([first!, second!, third!], root, [
      { occurrence: "2026-12-08", title: "Họp riêng", zoneId: null, reserveZone: false, ...moved },
      { occurrence: "2026-12-09", cancelledAt: 5 },
      { occurrence: "2026-12-20", cancelledAt: 5 },
    ]),
  ).toEqual([
    { ...first!, ...root, cancelledAt: null },
    {
      occurrence: "2026-12-08",
      title: "Họp riêng",
      description: "",
      kind: "meeting",
      zoneId: null,
      reserveZone: false,
      createNotes: true,
      ...moved,
      cancelledAt: null,
    },
    { ...third!, ...root, cancelledAt: 5 },
  ]);
});
test("overlap inside a list ignores order and touching ends", () => {
  const at = (from: number, to: number) => ({ startsAt: from, endsAt: to });
  expect(hasOverlap([at(20, 30), at(0, 10), at(10, 20)])).toBe(false);
  expect(hasOverlap([at(20, 30), at(0, 10), at(9, 12)])).toBe(true);
  expect(hasOverlap([])).toBe(false);
});
