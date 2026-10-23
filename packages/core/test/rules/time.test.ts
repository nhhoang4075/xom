import { describe, expect, test } from "bun:test";
import { dayIndex, dayKey, dayStart, splitByDay, weekIndex, weekIndexOfDay } from "#src/rules/time.ts";

const at = (iso: string) => Date.parse(iso);
const HOUR = 3_600_000;
const VN = "Asia/Ho_Chi_Minh";
const NY = "America/New_York";
const PARIS = "Europe/Paris";
const LORD_HOWE = "Australia/Lord_Howe";
const KIRI = "Pacific/Kiritimati";

describe("Asia/Ho_Chi_Minh (UTC+7, không giờ mùa hè)", () => {
  test("23:59 VN vẫn là hôm đó, 00:00 VN sang ngày mới", () => {
    expect(dayKey(at("2026-10-17T16:59:59Z"), VN)).toBe("2026-10-17");
    expect(dayKey(at("2026-10-17T17:00:00Z"), VN)).toBe("2026-10-18");
  });
  test("dayIndex: 17/10/2026 là ngày thứ 20743 kể từ 01/01/1970", () => {
    expect(dayIndex(at("2026-10-17T05:00:00Z"), VN)).toBe(20743);
    expect(dayIndex(at("2026-10-17T16:59:59.999Z"), VN)).toBe(20743);
    expect(dayIndex(at("2026-10-17T17:00:00Z"), VN)).toBe(20744);
  });
  test("dayIndex 0 là 01/01/1970 theo lịch của múi giờ đó (UTC)", () => {
    expect(dayIndex(0, "UTC")).toBe(0);
    expect(dayIndex(-1, "UTC")).toBe(-1);
  });
  test("dayStart là 00:00 giờ VN", () => {
    const d = dayIndex(at("2026-10-17T05:00:00Z"), VN);
    expect(new Date(dayStart(d, VN)).toISOString()).toBe("2026-10-16T17:00:00.000Z");
  });
  test("tuần bắt đầu thứ Hai giờ VN", () => {
    const sun = at("2026-10-18T16:00:00Z"); // CN 23:00 VN
    const mon = at("2026-10-18T17:00:00Z"); // T2 00:00 VN
    expect(weekIndex(mon, VN)).toBe(weekIndex(sun, VN) + 1);
    expect(weekIndex(at("2026-10-13T00:00:00Z"), VN)).toBe(weekIndex(sun, VN)); // T3 cùng tuần
  });
  test("cắt khoảng qua nửa đêm VN", () => {
    const s = splitByDay(at("2026-10-17T16:30:00Z"), at("2026-10-17T17:45:00Z"), VN);
    expect(s.length).toBe(2);
    expect((s[0]!.to - s[0]!.from) / 60000).toBe(30);
    expect((s[1]!.to - s[1]!.from) / 60000).toBe(45);
    expect(splitByDay(5, 5, VN)).toEqual([]);
  });
});

describe("cùng một mốc, mỗi múi giờ một ngày", () => {
  test("2026-10-17T20:00Z: New_York còn 17/10, VN và Kiritimati đã 18/10", () => {
    const t = at("2026-10-17T20:00:00Z");
    expect(dayKey(t, NY)).toBe("2026-10-17"); // 16:00 EDT
    expect(dayKey(t, VN)).toBe("2026-10-18"); // 03:00
    expect(dayKey(t, KIRI)).toBe("2026-10-18"); // 10:00
    expect(dayKey(t, "UTC")).toBe("2026-10-17");
  });
  test("Pacific/Kiritimati (UTC+14): 00:00 địa phương là 10:00Z hôm trước", () => {
    expect(dayKey(at("2026-10-17T09:59:59Z"), KIRI)).toBe("2026-10-17");
    expect(dayKey(at("2026-10-17T10:00:00Z"), KIRI)).toBe("2026-10-18");
    const d = dayIndex(at("2026-10-17T10:00:00Z"), KIRI);
    expect(new Date(dayStart(d, KIRI)).toISOString()).toBe("2026-10-17T10:00:00.000Z");
  });
  test("dayKey khớp dayIndex ở nhiều múi giờ", () => {
    const t = at("2026-02-28T23:30:00Z");
    expect(dayKey(t, NY)).toBe("2026-02-28");
    expect(dayKey(t, PARIS)).toBe("2026-03-01"); // 00:30 CET
    expect(dayIndex(t, PARIS)).toBe(dayIndex(t, NY) + 1);
  });
});

describe("America/New_York chuyển giờ mùa hè", () => {
  test("08/03/2026 dài 23 giờ (EST sang EDT lúc 02:00)", () => {
    const d = dayIndex(at("2026-03-08T12:00:00Z"), NY);
    expect(dayKey(at("2026-03-08T12:00:00Z"), NY)).toBe("2026-03-08");
    expect(new Date(dayStart(d, NY)).toISOString()).toBe("2026-03-08T05:00:00.000Z"); // 00:00 EST
    expect(new Date(dayStart(d + 1, NY)).toISOString()).toBe("2026-03-09T04:00:00.000Z"); // 00:00 EDT
    expect((dayStart(d + 1, NY) - dayStart(d, NY)) / HOUR).toBe(23);
  });
  test("01/11/2026 dài 25 giờ (EDT về EST lúc 02:00)", () => {
    const d = dayIndex(at("2026-11-01T12:00:00Z"), NY);
    expect(dayKey(at("2026-11-01T12:00:00Z"), NY)).toBe("2026-11-01");
    expect(new Date(dayStart(d, NY)).toISOString()).toBe("2026-11-01T04:00:00.000Z"); // 00:00 EDT
    expect(new Date(dayStart(d + 1, NY)).toISOString()).toBe("2026-11-02T05:00:00.000Z"); // 00:00 EST
    expect((dayStart(d + 1, NY) - dayStart(d, NY)) / HOUR).toBe(25);
  });
  test("ngày thường dài 24 giờ", () => {
    const d = dayIndex(at("2026-10-17T12:00:00Z"), NY);
    expect((dayStart(d + 1, NY) - dayStart(d, NY)) / HOUR).toBe(24);
  });
  test("splitByDay cắt đúng ranh giới ngày 23 giờ và 25 giờ", () => {
    // 07/03 20:00 EST -> 09/03 03:00 EDT: 4 giờ + 23 giờ + 3 giờ
    const a = splitByDay(at("2026-03-08T01:00:00Z"), at("2026-03-09T07:00:00Z"), NY);
    expect(a.map((s) => (s.to - s.from) / HOUR)).toEqual([4, 23, 3]);
    expect(a.map((s) => s.day)).toEqual([a[0]!.day, a[0]!.day + 1, a[0]!.day + 2]);
    expect(a[0]!.to).toBe(at("2026-03-08T05:00:00Z"));
    expect(a[1]!.to).toBe(at("2026-03-09T04:00:00Z"));
    // 31/10 22:00 EDT -> 02/11 01:00 EST: 2 giờ + 25 giờ + 1 giờ
    const b = splitByDay(at("2026-11-01T02:00:00Z"), at("2026-11-02T06:00:00Z"), NY);
    expect(b.map((s) => (s.to - s.from) / HOUR)).toEqual([2, 25, 1]);
  });
  test("khoảng liền mạch: các lát nối nhau, không hở không chồng", () => {
    const from = at("2026-03-07T00:00:00Z");
    const to = at("2026-03-12T00:00:00Z");
    const s = splitByDay(from, to, NY);
    expect(s[0]!.from).toBe(from);
    expect(s.at(-1)!.to).toBe(to);
    for (let i = 1; i < s.length; i++) expect(s[i]!.from).toBe(s[i - 1]!.to);
  });
  test("giờ lặp 01:xx ngày 01/11 thuộc cùng một ngày", () => {
    expect(dayKey(at("2026-11-01T05:30:00Z"), NY)).toBe("2026-11-01"); // 01:30 EDT
    expect(dayKey(at("2026-11-01T06:30:00Z"), NY)).toBe("2026-11-01"); // 01:30 EST (lần hai)
    expect(dayKey(at("2026-11-02T04:59:59Z"), NY)).toBe("2026-11-01"); // 23:59:59 EST
    expect(dayKey(at("2026-11-02T05:00:00Z"), NY)).toBe("2026-11-02");
  });
});

describe("Europe/Paris chuyển giờ mùa hè", () => {
  test("29/03/2026 dài 23 giờ", () => {
    const d = dayIndex(at("2026-03-29T12:00:00Z"), PARIS);
    expect(new Date(dayStart(d, PARIS)).toISOString()).toBe("2026-03-28T23:00:00.000Z"); // 00:00 CET
    expect(new Date(dayStart(d + 1, PARIS)).toISOString()).toBe("2026-03-29T22:00:00.000Z"); // 00:00 CEST
    expect((dayStart(d + 1, PARIS) - dayStart(d, PARIS)) / HOUR).toBe(23);
  });
  test("25/10/2026 dài 25 giờ", () => {
    const d = dayIndex(at("2026-10-25T12:00:00Z"), PARIS);
    expect(new Date(dayStart(d, PARIS)).toISOString()).toBe("2026-10-24T22:00:00.000Z"); // 00:00 CEST
    expect(new Date(dayStart(d + 1, PARIS)).toISOString()).toBe("2026-10-25T23:00:00.000Z"); // 00:00 CET
    expect((dayStart(d + 1, PARIS) - dayStart(d, PARIS)) / HOUR).toBe(25);
  });
  test("splitByDay qua ngày 25 giờ", () => {
    const s = splitByDay(at("2026-10-24T20:00:00Z"), at("2026-10-26T00:00:00Z"), PARIS);
    expect(s.map((x) => (x.to - x.from) / HOUR)).toEqual([2, 25, 1]);
  });
});

describe("Australia/Lord_Howe (giờ mùa hè lệch 30 phút)", () => {
  test("04/10/2026 dài 23,5 giờ (UTC+10:30 sang +11:00 lúc 02:00)", () => {
    const d = dayIndex(at("2026-10-04T00:00:00Z"), LORD_HOWE);
    expect(dayKey(at("2026-10-04T00:00:00Z"), LORD_HOWE)).toBe("2026-10-04");
    expect(new Date(dayStart(d, LORD_HOWE)).toISOString()).toBe("2026-10-03T13:30:00.000Z");
    expect(new Date(dayStart(d + 1, LORD_HOWE)).toISOString()).toBe("2026-10-04T13:00:00.000Z");
    expect((dayStart(d + 1, LORD_HOWE) - dayStart(d, LORD_HOWE)) / HOUR).toBe(23.5);
  });
  test("05/04/2026 dài 24,5 giờ (UTC+11:00 về +10:30 lúc 02:00)", () => {
    const d = dayIndex(at("2026-04-05T00:00:00Z"), LORD_HOWE);
    expect(new Date(dayStart(d, LORD_HOWE)).toISOString()).toBe("2026-04-04T13:00:00.000Z");
    expect(new Date(dayStart(d + 1, LORD_HOWE)).toISOString()).toBe("2026-04-05T13:30:00.000Z");
    expect((dayStart(d + 1, LORD_HOWE) - dayStart(d, LORD_HOWE)) / HOUR).toBe(24.5);
  });
  test("ranh giới ngày lệch nửa giờ", () => {
    expect(dayKey(at("2026-06-14T13:29:59Z"), LORD_HOWE)).toBe("2026-06-14"); // mùa đông UTC+10:30
    expect(dayKey(at("2026-06-14T13:30:00Z"), LORD_HOWE)).toBe("2026-06-15");
  });
});

describe("tuần bắt đầu thứ Hai", () => {
  test("weekIndexOfDay: 01/01/1970 (thứ Năm) cùng tuần với thứ Hai 29/12/1969", () => {
    expect(weekIndexOfDay(0)).toBe(0);
    expect(weekIndexOfDay(-3)).toBe(0); // thứ Hai 29/12/1969
    expect(weekIndexOfDay(-4)).toBe(-1); // Chủ nhật 28/12/1969
    expect(weekIndexOfDay(4)).toBe(1); // thứ Hai 05/01/1970
  });
  test("New_York: Chủ nhật 23:59:59 EDT còn tuần trước, thứ Hai 00:00 EDT sang tuần mới (09/03/2026)", () => {
    const sun = at("2026-03-09T03:59:59Z"); // CN 08/03 23:59:59 EDT
    const mon = at("2026-03-09T04:00:00Z"); // T2 09/03 00:00 EDT
    expect(weekIndex(mon, NY)).toBe(weekIndex(sun, NY) + 1);
    expect(weekIndex(at("2026-03-16T03:59:59Z"), NY)).toBe(weekIndex(mon, NY)); // CN 15/03 23:59:59 EDT
    expect(weekIndex(at("2026-03-16T04:00:00Z"), NY)).toBe(weekIndex(mon, NY) + 1);
  });
  test("cùng mốc, tuần khác nhau theo múi giờ: CN 23:00 New_York đã là thứ Hai ở VN", () => {
    const t = at("2026-10-19T03:00:00Z"); // CN 18/10 23:00 EDT, T2 19/10 10:00 VN
    expect(weekIndex(t, VN)).toBe(weekIndex(t, NY) + 1);
  });
  test("Kiritimati: thứ Hai 00:00 địa phương = Chủ nhật 10:00Z", () => {
    expect(weekIndex(at("2026-10-18T10:00:00Z"), KIRI)).toBe(weekIndex(at("2026-10-18T09:59:59Z"), KIRI) + 1);
  });
});
