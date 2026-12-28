import { expect, test } from "bun:test";
import type { CreateMeetupRequest, Meetup } from "@xom/protocol";
import { meetupChanges } from "#src/lib/calendar/meetup-changes.ts";
import { meetupPageHref } from "#src/lib/calendar/meetup-route.ts";
import { calendarTimeZone, meetupEnd, zonedInstant, zonedParts } from "#src/lib/calendar/zoned-time.ts";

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
});

test("an end at or before the start is on the next day", () => {
  const end = (date: string, from: string, to: string) =>
    meetupEnd(date, from, to, "Asia/Ho_Chi_Minh")?.toISOString();
  expect(end("2026-12-31", "22:00", "01:00")).toBe("2026-12-31T18:00:00.000Z");
  expect(end("2026-12-31", "20:00", "08:00")).toBe("2027-01-01T01:00:00.000Z");
  expect(end("2026-12-31", "20:00", "21:00")).toBe("2026-12-31T14:00:00.000Z");
  expect(end("", "22:00", "01:00")).toBeUndefined();
});

test("a link names the occurrence of a repeating meetup only", () => {
  const link = { spaceId: "s", meetupId: "m", occurrence: "2026-12-23" };
  expect(meetupPageHref({ ...link, rrule: "FREQ=WEEKLY" })).toBe("/s/s/meetups/m?occurrence=2026-12-23");
  expect(meetupPageHref({ ...link, rrule: null })).toBe("/s/s/meetups/m");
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
  createNotes: false,
};
const meetup = { ...body, rrule: "FREQ=WEEKLY;BYDAY=WE;COUNT=4" } as Meetup;

test("an edit sends only what changed and keeps a rule the dialog cannot show", () => {
  expect(meetupChanges(meetup, body, "series")).toBeNull();
  expect(meetupChanges(meetup, { ...body, title: "Mới" }, "series")).toEqual({ title: "Mới" });
  expect(meetupChanges(meetup, { ...body, rrule: null }, "series")).toEqual({ rrule: null });
  expect(meetupChanges(meetup, { ...body, createNotes: true }, "series")).toEqual({ createNotes: true });
  expect(meetupChanges(meetup, { ...body, createNotes: true }, "occurrence")).toBeNull();
  expect(meetupChanges(meetup, { ...body, endsAt: "2026-12-16T15:00:00.000Z" }, "series")).toEqual({
    startsAt: body.startsAt,
    endsAt: "2026-12-16T15:00:00.000Z",
  });
  expect(
    meetupChanges(meetup, { ...body, rrule: null, endsAt: "2026-12-16T15:00:00.000Z" }, "occurrence"),
  ).toEqual({ endsAt: "2026-12-16T15:00:00.000Z" });
});
