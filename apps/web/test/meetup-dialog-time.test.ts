import { expect, test } from "bun:test";
import type { CreateMeetupRequest, Meetup } from "@xom/protocol";
import { meetupChanges } from "#src/lib/calendar/meetup-changes.ts";
import { calendarTimeZone, nextDate, zonedInstant, zonedParts } from "#src/lib/calendar/zoned-time.ts";

test("dialog times are read and shown in the time zone of the xóm", () => {
  expect(zonedInstant("2026-12-16", "20:00", "Asia/Ho_Chi_Minh")?.toISOString()).toBe(
    "2026-12-16T13:00:00.000Z",
  );
  expect(zonedInstant("2026-12-16", "20:00", "America/New_York")?.toISOString()).toBe(
    "2026-12-17T01:00:00.000Z",
  );
  expect(zonedParts(Date.parse("2026-12-16T18:30:00.000Z"), "Asia/Ho_Chi_Minh")).toEqual({
    date: "2026-12-17",
    time: "01:30",
  });
  expect(zonedInstant("", "20:00", "Asia/Ho_Chi_Minh")).toBeNull();
  expect(nextDate("2026-12-31")).toBe("2027-01-01");
});

test("a xóm without a time zone uses the zone of the person creating the event", () => {
  expect(calendarTimeZone({ timezone: "Europe/Berlin" }, { timeZone: "Asia/Tokyo" })).toBe("Europe/Berlin");
  expect(calendarTimeZone({}, { timeZone: "Asia/Tokyo" })).toBe("Asia/Tokyo");
  expect(calendarTimeZone(null, undefined)).toBe("Asia/Ho_Chi_Minh");
});

const body: CreateMeetupRequest = {
  title: "Họp tuần",
  description: "",
  kind: "meeting",
  zoneId: null,
  reserveZone: false,
  startsAt: "2026-12-16T13:00:00.000Z",
  endsAt: "2026-12-16T14:00:00.000Z",
  rrule: "FREQ=WEEKLY",
};
const meetup = { ...body, rrule: "FREQ=WEEKLY;BYDAY=WE;COUNT=4" } as Meetup;

test("an edit sends only what changed and keeps a rule the dialog cannot show", () => {
  expect(meetupChanges(meetup, body, "series")).toBeNull();
  expect(meetupChanges(meetup, { ...body, title: "Mới" }, "series")).toEqual({ title: "Mới" });
  expect(meetupChanges(meetup, { ...body, rrule: null }, "series")).toEqual({ rrule: null });
  expect(
    meetupChanges(meetup, { ...body, rrule: null, endsAt: "2026-12-16T15:00:00.000Z" }, "occurrence"),
  ).toEqual({ endsAt: "2026-12-16T15:00:00.000Z" });
});
