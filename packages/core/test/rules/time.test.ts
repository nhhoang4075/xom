import { describe, expect, test } from "bun:test";
import { splitByVnDay, vnDayIndex, vnDayKey, vnDayStart, vnWeekIndex } from "#src/rules/time.ts";

const at = (iso: string) => Date.parse(iso);

describe("giờ VN", () => {
  test("23:59 VN vẫn là hôm đó, 00:00 VN sang ngày mới", () => {
    expect(vnDayKey(at("2026-10-17T16:59:59Z"))).toBe("2026-10-17");
    expect(vnDayKey(at("2026-10-17T17:00:00Z"))).toBe("2026-10-18");
  });
  test("vnDayStart là 00:00 giờ VN", () => {
    const d = vnDayIndex(at("2026-10-17T05:00:00Z"));
    expect(new Date(vnDayStart(d)).toISOString()).toBe("2026-10-16T17:00:00.000Z");
  });
  test("tuần bắt đầu thứ Hai giờ VN", () => {
    const sun = at("2026-10-18T16:00:00Z"); // CN 23:00 VN
    const mon = at("2026-10-18T17:00:00Z"); // T2 00:00 VN
    expect(vnWeekIndex(mon)).toBe(vnWeekIndex(sun) + 1);
    expect(vnWeekIndex(at("2026-10-13T00:00:00Z"))).toBe(vnWeekIndex(sun)); // T3 cùng tuần
  });
  test("cắt khoảng qua nửa đêm VN", () => {
    const s = splitByVnDay(at("2026-10-17T16:30:00Z"), at("2026-10-17T17:45:00Z"));
    expect(s.length).toBe(2);
    expect((s[0]!.to - s[0]!.from) / 60000).toBe(30);
    expect((s[1]!.to - s[1]!.from) / 60000).toBe(45);
    expect(splitByVnDay(5, 5)).toEqual([]);
  });
});
