import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import { seriesToEdit } from "#src/lib/calendar/series-edit.ts";

const now = Date.parse("2026-12-20T00:00:00.000Z");
const on = (occurrence: string, hour: string, overrides: Partial<Meetup> = {}) =>
  ({
    meetupId: "m",
    title: "Họp",
    description: "",
    kind: "meeting",
    zoneId: null,
    reserveZone: false,
    timezone: "Asia/Ho_Chi_Minh",
    rrule: "FREQ=DAILY",
    cancelledAt: null,
    occurrence,
    startsAt: `${occurrence}T${hour}:00:00.000Z`,
    endsAt: `${occurrence}T${hour}:30:00.000Z`,
    ...overrides,
  }) as Meetup;

test("a series whose first occurrence was kept opens with the values of the ones still to come", () => {
  const first = on("2026-12-18", "03", { title: "Cũ" });
  const upcoming = [on("2026-12-20", "05"), on("2026-12-21", "05")];
  expect(seriesToEdit(first, upcoming, now)).toEqual(on("2026-12-18", "05"));
});

test("an occurrence changed alone is not taken for the series", () => {
  const first = on("2026-12-18", "03", { title: "Cũ" });
  const upcoming = [
    on("2026-12-20", "09", { title: "Riêng" }),
    on("2026-12-21", "05"),
    on("2026-12-22", "05"),
  ];
  expect(seriesToEdit(first, upcoming, now)).toEqual(on("2026-12-18", "05"));
});

test("a series that was never edited, has not started or has nothing left opens as it is", () => {
  const first = on("2026-12-18", "03");
  expect(seriesToEdit(first, [on("2026-12-20", "09"), on("2026-12-21", "03")], now)).toBe(first);
  expect(seriesToEdit(first, [], now)).toBe(first);
  expect(
    seriesToEdit(first, [on("2026-12-20", "09", { cancelledAt: "2026-12-19T00:00:00.000Z" })], now),
  ).toBe(first);
  const later = on("2026-12-21", "03");
  expect(seriesToEdit(later, [on("2026-12-22", "09")], now)).toBe(later);
});
