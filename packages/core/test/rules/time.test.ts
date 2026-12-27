import { describe, expect, test } from "bun:test";
import {
  dayIndex,
  dayKey,
  dayKeyOfDay,
  dayStart,
  splitByDay,
  weekIndex,
  weekIndexOfDay,
  weekStartDay,
} from "#src/rules/time.ts";

const at = (iso: string) => Date.parse(iso);
const HOUR = 3_600_000;
const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const PARIS = "Europe/Paris";
const LORD_HOWE = "Australia/Lord_Howe";
const KIRI = "Pacific/Kiritimati";

describe("Asia/Ho_Chi_Minh (UTC+7, no daylight saving)", () => {
  test("23:59 in VN is still the same day; 00:00 VN starts a new day", () => {
    expect(dayKey(at("2026-10-17T16:59:59Z"), VN)).toBe("2026-10-17");
    expect(dayKey(at("2026-10-17T17:00:00Z"), VN)).toBe("2026-10-18");
  });
  test("dayIndex: 17/10/2026 is day 20743 since 01/01/1970", () => {
    expect(dayIndex(at("2026-10-17T05:00:00Z"), VN)).toBe(20743);
    expect(dayIndex(at("2026-10-17T16:59:59.999Z"), VN)).toBe(20743);
    expect(dayIndex(at("2026-10-17T17:00:00Z"), VN)).toBe(20744);
  });
  test("dayIndex 0 is 01/01/1970 in that zone's calendar (UTC)", () => {
    expect(dayIndex(0, "UTC")).toBe(0);
    expect(dayIndex(-1, "UTC")).toBe(-1);
  });
  test("dayStart is 00:00 VN time", () => {
    const d = dayIndex(at("2026-10-17T05:00:00Z"), VN);
    expect(new Date(dayStart(d, VN)).toISOString()).toBe("2026-10-16T17:00:00.000Z");
  });
  test("weeks start on Monday, VN time", () => {
    const sun = at("2026-10-18T16:00:00Z");
    const mon = at("2026-10-18T17:00:00Z");
    expect(weekIndex(mon, VN)).toBe(weekIndex(sun, VN) + 1);
    expect(weekIndex(at("2026-10-13T00:00:00Z"), VN)).toBe(weekIndex(sun, VN));
  });
  test("a range crossing midnight in VN is split", () => {
    const s = splitByDay(at("2026-10-17T16:30:00Z"), at("2026-10-17T17:45:00Z"), VN);
    expect(s.length).toBe(2);
    expect((s[0]!.to - s[0]!.from) / 60000).toBe(30);
    expect((s[1]!.to - s[1]!.from) / 60000).toBe(45);
    expect(splitByDay(5, 5, VN)).toEqual([]);
  });
});

describe("one instant, one day per time zone", () => {
  test("2026-10-17T20:00Z: New_York is still 17/10, VN and Kiritimati are already 18/10", () => {
    const t = at("2026-10-17T20:00:00Z");
    expect(dayKey(t, NY)).toBe("2026-10-17");
    expect(dayKey(t, VN)).toBe("2026-10-18");
    expect(dayKey(t, KIRI)).toBe("2026-10-18");
    expect(dayKey(t, "UTC")).toBe("2026-10-17");
  });
  test("Pacific/Kiritimati (UTC+14): local 00:00 is 10:00Z the day before", () => {
    expect(dayKey(at("2026-10-17T09:59:59Z"), KIRI)).toBe("2026-10-17");
    expect(dayKey(at("2026-10-17T10:00:00Z"), KIRI)).toBe("2026-10-18");
    const d = dayIndex(at("2026-10-17T10:00:00Z"), KIRI);
    expect(new Date(dayStart(d, KIRI)).toISOString()).toBe("2026-10-17T10:00:00.000Z");
  });
  test("dayKey matches dayIndex across several time zones", () => {
    const t = at("2026-02-28T23:30:00Z");
    expect(dayKey(t, NY)).toBe("2026-02-28");
    expect(dayKey(t, PARIS)).toBe("2026-03-01");
    expect(dayIndex(t, PARIS)).toBe(dayIndex(t, NY) + 1);
  });
});

describe("America/New_York daylight saving changes", () => {
  test("08/03/2026 is 23 hours long (EST to EDT at 02:00)", () => {
    const d = dayIndex(at("2026-03-08T12:00:00Z"), NY);
    expect(dayKey(at("2026-03-08T12:00:00Z"), NY)).toBe("2026-03-08");
    expect(new Date(dayStart(d, NY)).toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(new Date(dayStart(d + 1, NY)).toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect((dayStart(d + 1, NY) - dayStart(d, NY)) / HOUR).toBe(23);
  });
  test("01/11/2026 is 25 hours long (EDT back to EST at 02:00)", () => {
    const d = dayIndex(at("2026-11-01T12:00:00Z"), NY);
    expect(dayKey(at("2026-11-01T12:00:00Z"), NY)).toBe("2026-11-01");
    expect(new Date(dayStart(d, NY)).toISOString()).toBe("2026-11-01T04:00:00.000Z");
    expect(new Date(dayStart(d + 1, NY)).toISOString()).toBe("2026-11-02T05:00:00.000Z");
    expect((dayStart(d + 1, NY) - dayStart(d, NY)) / HOUR).toBe(25);
  });
  test("an ordinary day is 24 hours long", () => {
    const d = dayIndex(at("2026-10-17T12:00:00Z"), NY);
    expect((dayStart(d + 1, NY) - dayStart(d, NY)) / HOUR).toBe(24);
  });
  test("splitByDay cuts exactly at the boundaries of 23-hour and 25-hour days", () => {
    const a = splitByDay(at("2026-03-08T01:00:00Z"), at("2026-03-09T07:00:00Z"), NY);
    expect(a.map((s) => (s.to - s.from) / HOUR)).toEqual([4, 23, 3]);
    expect(a.map((s) => s.day)).toEqual([a[0]!.day, a[0]!.day + 1, a[0]!.day + 2]);
    expect(a[0]!.to).toBe(at("2026-03-08T05:00:00Z"));
    expect(a[1]!.to).toBe(at("2026-03-09T04:00:00Z"));
    const b = splitByDay(at("2026-11-01T02:00:00Z"), at("2026-11-02T06:00:00Z"), NY);
    expect(b.map((s) => (s.to - s.from) / HOUR)).toEqual([2, 25, 1]);
  });
  test("a continuous range: slices join with no gap or overlap", () => {
    const from = at("2026-03-07T00:00:00Z");
    const to = at("2026-03-12T00:00:00Z");
    const s = splitByDay(from, to, NY);
    expect(s[0]!.from).toBe(from);
    expect(s.at(-1)!.to).toBe(to);
    for (let i = 1; i < s.length; i++) expect(s[i]!.from).toBe(s[i - 1]!.to);
  });
  test("the repeated 01:xx hour on 01/11 belongs to the same day", () => {
    expect(dayKey(at("2026-11-01T05:30:00Z"), NY)).toBe("2026-11-01");
    expect(dayKey(at("2026-11-01T06:30:00Z"), NY)).toBe("2026-11-01");
    expect(dayKey(at("2026-11-02T04:59:59Z"), NY)).toBe("2026-11-01");
    expect(dayKey(at("2026-11-02T05:00:00Z"), NY)).toBe("2026-11-02");
  });
});

describe("Europe/Paris daylight saving changes", () => {
  test("29/03/2026 is 23 hours long", () => {
    const d = dayIndex(at("2026-03-29T12:00:00Z"), PARIS);
    expect(new Date(dayStart(d, PARIS)).toISOString()).toBe("2026-03-28T23:00:00.000Z");
    expect(new Date(dayStart(d + 1, PARIS)).toISOString()).toBe("2026-03-29T22:00:00.000Z");
    expect((dayStart(d + 1, PARIS) - dayStart(d, PARIS)) / HOUR).toBe(23);
  });
  test("25/10/2026 is 25 hours long", () => {
    const d = dayIndex(at("2026-10-25T12:00:00Z"), PARIS);
    expect(new Date(dayStart(d, PARIS)).toISOString()).toBe("2026-10-24T22:00:00.000Z");
    expect(new Date(dayStart(d + 1, PARIS)).toISOString()).toBe("2026-10-25T23:00:00.000Z");
    expect((dayStart(d + 1, PARIS) - dayStart(d, PARIS)) / HOUR).toBe(25);
  });
  test("splitByDay across a 25-hour day", () => {
    const s = splitByDay(at("2026-10-24T20:00:00Z"), at("2026-10-26T00:00:00Z"), PARIS);
    expect(s.map((x) => (x.to - x.from) / HOUR)).toEqual([2, 25, 1]);
  });
});

describe("Australia/Lord_Howe (30-minute daylight saving shift)", () => {
  test("04/10/2026 is 23.5 hours long (UTC+10:30 to +11:00 at 02:00)", () => {
    const d = dayIndex(at("2026-10-04T00:00:00Z"), LORD_HOWE);
    expect(dayKey(at("2026-10-04T00:00:00Z"), LORD_HOWE)).toBe("2026-10-04");
    expect(new Date(dayStart(d, LORD_HOWE)).toISOString()).toBe("2026-10-03T13:30:00.000Z");
    expect(new Date(dayStart(d + 1, LORD_HOWE)).toISOString()).toBe("2026-10-04T13:00:00.000Z");
    expect((dayStart(d + 1, LORD_HOWE) - dayStart(d, LORD_HOWE)) / HOUR).toBe(23.5);
  });
  test("05/04/2026 is 24.5 hours long (UTC+11:00 back to +10:30 at 02:00)", () => {
    const d = dayIndex(at("2026-04-05T00:00:00Z"), LORD_HOWE);
    expect(new Date(dayStart(d, LORD_HOWE)).toISOString()).toBe("2026-04-04T13:00:00.000Z");
    expect(new Date(dayStart(d + 1, LORD_HOWE)).toISOString()).toBe("2026-04-05T13:30:00.000Z");
    expect((dayStart(d + 1, LORD_HOWE) - dayStart(d, LORD_HOWE)) / HOUR).toBe(24.5);
  });
  test("day boundaries shifted by half an hour", () => {
    expect(dayKey(at("2026-06-14T13:29:59Z"), LORD_HOWE)).toBe("2026-06-14");
    expect(dayKey(at("2026-06-14T13:30:00Z"), LORD_HOWE)).toBe("2026-06-15");
  });
});

describe("weeks start on Monday", () => {
  test("weekIndexOfDay: 01/01/1970 (Thursday) is in the same week as Monday 29/12/1969", () => {
    expect(weekIndexOfDay(0)).toBe(0);
    expect(weekIndexOfDay(-3)).toBe(0);
    expect(weekIndexOfDay(-4)).toBe(-1);
    expect(weekIndexOfDay(4)).toBe(1);
  });
  test("weekStartDay is the Monday of every day of the week 21/12 to 27/12/2026", () => {
    const monday = Date.parse("2026-12-21") / 86_400_000;
    for (let day = monday; day < monday + 7; day++) expect(dayKeyOfDay(weekStartDay(day))).toBe("2026-12-21");
    expect(dayKeyOfDay(weekStartDay(monday - 1))).toBe("2026-12-14");
    expect(dayKeyOfDay(weekStartDay(monday + 7))).toBe("2026-12-28");
  });
  test("New_York: Sunday 23:59:59 EDT is still the previous week; Monday 00:00 EDT starts the new week (09/03/2026)", () => {
    const sun = at("2026-03-09T03:59:59Z");
    const mon = at("2026-03-09T04:00:00Z");
    expect(weekIndex(mon, NY)).toBe(weekIndex(sun, NY) + 1);
    expect(weekIndex(at("2026-03-16T03:59:59Z"), NY)).toBe(weekIndex(mon, NY));
    expect(weekIndex(at("2026-03-16T04:00:00Z"), NY)).toBe(weekIndex(mon, NY) + 1);
  });
  test("same instant, different week by time zone: Sunday 23:00 New_York is already Monday in VN", () => {
    const t = at("2026-10-19T03:00:00Z");
    expect(weekIndex(t, VN)).toBe(weekIndex(t, NY) + 1);
  });
  test("Kiritimati: local Monday 00:00 = Sunday 10:00Z", () => {
    expect(weekIndex(at("2026-10-18T10:00:00Z"), KIRI)).toBe(weekIndex(at("2026-10-18T09:59:59Z"), KIRI) + 1);
  });
});
