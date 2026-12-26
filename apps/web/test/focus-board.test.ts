import { expect, test } from "bun:test";
import { DAY_MS } from "@xom/core/rules/time";
import {
  FOCUS_BOARD_DAYS,
  FOCUS_BOARD_WEEKS,
  focusDayRows,
  focusTotalText,
  focusWeekRows,
} from "#src/lib/focus-board.ts";

function dailyUntil(last: string, minutes: number) {
  return Array.from({ length: FOCUS_BOARD_DAYS }, (_, index) => ({
    date: new Date(Date.parse(last) - (FOCUS_BOARD_DAYS - 1 - index) * DAY_MS).toISOString().slice(0, 10),
    minutes,
  }));
}

test("the day view shows the last seven days, today first", () => {
  const rows = focusDayRows(dailyUntil("2026-12-23", 10));
  expect(rows.map((row) => row.label)).toEqual([
    "Hôm nay",
    "T3 22/12",
    "T2 21/12",
    "CN 20/12",
    "T7 19/12",
    "T6 18/12",
    "T5 17/12",
  ]);
  expect(rows.filter((row) => row.current)).toHaveLength(1);
});

test("the week view sums whole weeks from Monday and drops the cut one", () => {
  const rows = focusWeekRows(dailyUntil("2026-12-23", 10));
  expect(rows).toHaveLength(FOCUS_BOARD_WEEKS);
  expect(rows.slice(0, 2)).toEqual([
    { key: "2026-12-21", label: "Tuần này", minutes: 30, current: true },
    { key: "2026-12-14", label: "14/12 – 20/12", minutes: 70, current: false },
  ]);
  expect(rows.slice(1).every((row) => row.minutes === 70)).toBe(true);
});

test("a board that ends on Sunday has eight whole weeks", () => {
  const rows = focusWeekRows(dailyUntil("2026-12-27", 1));
  expect(rows.map((row) => row.minutes)).toEqual(Array(FOCUS_BOARD_WEEKS).fill(7));
});

test("minutes read as hours and minutes", () => {
  expect([0, 59, 60, 135].map(focusTotalText)).toEqual(["0 phút", "59 phút", "1 giờ", "2 giờ 15 phút"]);
});
