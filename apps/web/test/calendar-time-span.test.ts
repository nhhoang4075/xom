import { expect, test } from "bun:test";
import { shiftedEnd, spanSummary } from "#src/lib/calendar/time-span.ts";

test("moving the start keeps the length, across midnight too", () => {
  expect(shiftedEnd("13:00", "14:00", "16:00")).toBe("17:00");
  expect(shiftedEnd("13:00", "14:30", "23:15")).toBe("00:45");
});

test("a length outside the limits becomes one hour when the start moves", () => {
  expect(shiftedEnd("16:00", "14:00", "09:00")).toBe("10:00");
});

test("the summary names the length, the next day and the limit", () => {
  expect(spanSummary("13:00", "14:00")).toEqual({ text: "Kéo dài 1 giờ", allowed: true });
  expect(spanSummary("23:00", "00:30")).toEqual({
    text: "Kết thúc hôm sau, kéo dài 1 giờ 30 phút",
    allowed: true,
  });
  expect(spanSummary("16:00", "14:00")).toEqual({
    text: "Kết thúc hôm sau, kéo dài 22 giờ, chỉ được từ 5 phút đến 12 giờ",
    allowed: false,
  });
});
