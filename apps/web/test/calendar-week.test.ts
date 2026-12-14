import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import {
  dayLabel,
  groupByDay,
  localDateTime,
  meetupStatus,
  repeatLabel,
  rruleOf,
  timeRange,
  weekRange,
} from "#src/lib/calendar/week.ts";

function meetup(startsAt: string, endsAt: string, cancelledAt: string | null = null): Meetup {
  return { startsAt, endsAt, cancelledAt } as Meetup;
}

test("the week runs Monday to the next Monday", () => {
  const { from, to } = weekRange(new Date(2026, 11, 16, 10), 0);
  expect([from.getDate(), from.getDay()]).toEqual([14, 1]);
  expect(to.getDate()).toBe(21);
  expect(weekRange(new Date(2026, 11, 20), 0).from.getDate()).toBe(14);
  expect(weekRange(new Date(2026, 11, 16), 1).from.getDate()).toBe(21);
});

test("status follows the clock and a cancellation wins", () => {
  const start = new Date(2026, 11, 16, 20).toISOString();
  const end = new Date(2026, 11, 16, 21).toISOString();
  expect(meetupStatus(meetup(start, end), new Date(2026, 11, 16, 19).getTime())).toBe("upcoming");
  expect(meetupStatus(meetup(start, end), new Date(2026, 11, 16, 20, 30).getTime())).toBe("live");
  expect(meetupStatus(meetup(start, end), new Date(2026, 11, 16, 21).getTime())).toBe("ended");
  expect(meetupStatus(meetup(start, end, start), new Date(2026, 11, 16, 20, 30).getTime())).toBe("cancelled");
});

test("meetups group by local day in time order and days are labelled", () => {
  const a = meetup(new Date(2026, 11, 16, 20).toISOString(), new Date(2026, 11, 16, 21).toISOString());
  const b = meetup(new Date(2026, 11, 16, 9).toISOString(), new Date(2026, 11, 16, 10).toISOString());
  const c = meetup(new Date(2026, 11, 18, 9).toISOString(), new Date(2026, 11, 18, 10).toISOString());
  const groups = groupByDay([a, c, b]);
  expect(groups.map((g) => g.items.length)).toEqual([2, 1]);
  expect(groups[0]?.items[0]).toBe(b);
  const now = new Date(2026, 11, 16, 12);
  expect(dayLabel(new Date(2026, 11, 16), now)).toBe("Hôm nay · Thứ tư 16/12");
  expect(dayLabel(new Date(2026, 11, 17), now)).toBe("Ngày mai · Thứ năm 17/12");
  expect(dayLabel(new Date(2026, 11, 19), now)).toBe("Thứ bảy 19/12");
});

test("time ranges, repeat rules and local date times", () => {
  expect(
    timeRange(
      meetup(new Date(2026, 11, 16, 7, 5).toISOString(), new Date(2026, 11, 16, 20, 30).toISOString()),
    ),
  ).toBe("07:05–20:30");
  expect(rruleOf("none")).toBeNull();
  expect(rruleOf("weekly")).toBe("FREQ=WEEKLY");
  expect(repeatLabel("FREQ=DAILY")).toBe("Lặp hằng ngày");
  expect(repeatLabel(null)).toBeNull();
  expect(localDateTime("2026-12-16", "20:00").getHours()).toBe(20);
});
