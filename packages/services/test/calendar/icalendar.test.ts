import { expect, test } from "bun:test";
import { type IcalendarEvent, toIcalendar } from "#src/calendar/icalendar.ts";

const event: IcalendarEvent = {
  uid: "one@xom.app",
  startsAt: new Date("2026-12-26T03:00:00.000Z"),
  endsAt: new Date("2026-12-26T04:30:00.000Z"),
  updatedAt: new Date("2026-12-20T01:02:03.456Z"),
  title: "Họp",
  description: "",
  location: "Xóm",
  url: "https://xom.app/s/a/meetups/one",
  cancelled: false,
};
const now = new Date("2026-12-25T00:00:00.000Z");

test("an event is written as RFC 5545 with CRLF lines and UTC times", () => {
  expect(toIcalendar("Lịch Xóm", [event], now)).toBe(
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Xom//Calendar//VI",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:Lịch Xóm",
      "BEGIN:VEVENT",
      "UID:one@xom.app",
      "DTSTAMP:20261225T000000Z",
      "LAST-MODIFIED:20261220T010203Z",
      "DTSTART:20261226T030000Z",
      "DTEND:20261226T043000Z",
      "SUMMARY:Họp",
      "LOCATION:Xóm",
      "URL:https://xom.app/s/a/meetups/one",
      "STATUS:CONFIRMED",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  );
});

test("text cannot inject calendar lines", () => {
  const out = toIcalendar(
    "X",
    [{ ...event, title: "a, b; c\\d\u0007", description: "one\r\nEND:VEVENT\rtwo\nthree" }],
    now,
  );
  expect(out).toContain("SUMMARY:a\\, b\\; c\\\\d\r\n");
  expect(out).toContain("DESCRIPTION:one\\nEND:VEVENT\\ntwo\\nthree\r\n");
  expect(out.split("\r\n").filter((line) => line === "END:VEVENT")).toHaveLength(1);
});

test("long lines fold at 75 octets without splitting a character", () => {
  const description = "Buổi họp 🎉 ".repeat(40);
  const out = toIcalendar("X", [{ ...event, description }], now);
  for (const line of out.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(out.replaceAll("\r\n ", "")).toContain(`DESCRIPTION:${description}\r\n`);
});
