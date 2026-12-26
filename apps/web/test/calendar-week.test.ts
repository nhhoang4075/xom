import { expect, test } from "bun:test";
import type { Meetup } from "@xom/protocol";
import {
  addDays,
  dayLabel,
  groupByDay,
  meetupStatus,
  monthDays,
  monthLabel,
  monthRange,
  occurrenceKey,
  repeatLabel,
  repeatOf,
  replaceMeetup,
  rruleOf,
  shiftMonth,
  startOfWeek,
  timeRange,
  weekLabel,
  weekRange,
} from "#src/lib/calendar/week.ts";

function meetup(startsAt: string, endsAt: string, cancelledAt: string | null = null): Meetup {
  return { startsAt, endsAt, cancelledAt } as Meetup;
}

const TZ = "Asia/Ho_Chi_Minh";

test("the week runs Monday to the next Monday in the time zone of the xóm", () => {
  const { from, to } = weekRange("2026-12-16", TZ);
  expect([from.toISOString(), to.toISOString()]).toEqual([
    "2026-12-13T17:00:00.000Z",
    "2026-12-20T17:00:00.000Z",
  ]);
  expect(startOfWeek("2026-12-20")).toBe("2026-12-14");
  expect(startOfWeek(addDays("2026-12-16", 7))).toBe("2026-12-21");
  expect(weekLabel("2026-12-30")).toBe("28/12 – 3/1");
  const spring = weekRange("2026-03-08", "America/New_York");
  expect(spring.to.getTime() - spring.from.getTime()).toBe((7 * 24 - 1) * 60 * 60_000);
});

test("status follows the clock and a cancellation wins", () => {
  const start = new Date(2026, 11, 16, 20).toISOString();
  const end = new Date(2026, 11, 16, 21).toISOString();
  expect(meetupStatus(meetup(start, end), new Date(2026, 11, 16, 19).getTime())).toBe("upcoming");
  expect(meetupStatus(meetup(start, end), new Date(2026, 11, 16, 20, 30).getTime())).toBe("live");
  expect(meetupStatus(meetup(start, end), new Date(2026, 11, 16, 21).getTime())).toBe("ended");
  expect(meetupStatus(meetup(start, end, start), new Date(2026, 11, 16, 20, 30).getTime())).toBe("cancelled");
});

test("meetups group by day and show times in the time zone of the xóm", () => {
  const late = meetup("2026-12-16T18:30:00.000Z", "2026-12-16T19:30:00.000Z");
  const morning = meetup("2026-12-16T02:00:00.000Z", "2026-12-16T03:00:00.000Z");
  const evening = meetup("2026-12-16T13:00:00.000Z", "2026-12-16T14:00:00.000Z");
  const items = [late, evening, morning];
  expect(groupByDay(items, TZ)).toEqual([
    { key: "2026-12-16", items: [morning, evening] },
    { key: "2026-12-17", items: [late] },
  ]);
  expect(groupByDay(items, "America/New_York").map((group) => group.key)).toEqual([
    "2026-12-15",
    "2026-12-16",
  ]);
  expect(timeRange(late, TZ)).toBe("01:30–02:30");
  expect(timeRange(late, "Europe/Berlin")).toBe("19:30–20:30");
  expect(dayLabel("2026-12-16", "2026-12-16")).toBe("Hôm nay · Thứ tư 16/12");
  expect(dayLabel("2026-12-17", "2026-12-16")).toBe("Ngày mai · Thứ năm 17/12");
  expect(dayLabel("2026-12-19", "2026-12-16")).toBe("Thứ bảy 19/12");
});

test("repeat rules", () => {
  expect(rruleOf("none")).toBeNull();
  expect(rruleOf("weekly")).toBe("FREQ=WEEKLY");
  expect(repeatLabel("FREQ=DAILY")).toBe("Lặp hằng ngày");
  expect(repeatLabel(null)).toBeNull();
  for (const repeat of ["none", "daily", "weekly", "monthly"] as const) {
    expect(repeatOf(rruleOf(repeat))).toBe(repeat);
  }
  expect(repeatOf("FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4")).toBe("weekly");
  expect(repeatLabel("FREQ=MONTHLY")).toBe("Lặp hằng tháng");
});

test("calendar months follow the time zone and clamp the selected day across months", () => {
  const { from, to } = monthRange("2026-12-31", TZ);
  expect([from.toISOString(), to.toISOString()]).toEqual([
    "2026-11-30T17:00:00.000Z",
    "2026-12-31T17:00:00.000Z",
  ]);
  expect(monthLabel("2026-12-31")).toBe("Tháng 12/2026");
  expect(monthDays("2028-02-10")).toHaveLength(29);
  expect(shiftMonth("2026-12-31", 1)).toBe("2027-01-31");
  expect(shiftMonth("2028-03-31", -1)).toBe("2028-02-29");
  expect(shiftMonth("2027-01-31", 1)).toBe("2027-02-28");
});

test("an answer to a series keeps the time and title of each occurrence", () => {
  const day = (n: number) =>
    ({
      meetupId: "m",
      rrule: "FREQ=DAILY",
      title: `Lần ${n}`,
      occurrence: `2026-12-${n}`,
      myRsvp: null,
      startsAt: `2026-12-${n}T02:00:00.000Z`,
      endsAt: `2026-12-${n}T03:00:00.000Z`,
      cancelledAt: null,
    }) as Meetup;
  const items = replaceMeetup([day(16), day(17)], { ...day(10), myRsvp: "yes" });
  expect(items.map((m) => [m.title, m.startsAt, m.myRsvp])).toEqual([
    ["Lần 16", "2026-12-16T02:00:00.000Z", "yes"],
    ["Lần 17", "2026-12-17T02:00:00.000Z", "yes"],
  ]);
  expect(new Set(items.map(occurrenceKey)).size).toBe(2);
});
