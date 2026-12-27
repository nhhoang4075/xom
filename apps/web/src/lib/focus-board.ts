import { DAY_MS, weekStartDay } from "@xom/core/rules/time";
import type { FocusStats } from "@xom/protocol";

export const FOCUS_BOARD_WEEKS = 8;
export const FOCUS_BOARD_DAYS = FOCUS_BOARD_WEEKS * 7;

const DAYS_SHOWN = 7;
const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"] as const;

export type FocusBoardRow = { key: string; label: string; minutes: number; current: boolean };

export function shortDate(date: string): string {
  const [, month, day] = date.split("-");
  return `${day}/${month}`;
}

export function focusDayRows(daily: FocusStats["daily"]): FocusBoardRow[] {
  const shown = daily.slice(-DAYS_SHOWN);
  return shown
    .map(({ date, minutes }, index) => {
      const current = index === shown.length - 1;
      return {
        key: date,
        label: current ? "Hôm nay" : `${WEEKDAYS[new Date(date).getUTCDay()]} ${shortDate(date)}`,
        minutes,
        current,
      };
    })
    .reverse();
}

export function focusWeekRows(daily: FocusStats["daily"]): FocusBoardRow[] {
  const weeks = new Map<number, number>();
  for (const { date, minutes } of daily) {
    const start = weekStartDay(Date.parse(date) / DAY_MS);
    weeks.set(start, (weeks.get(start) ?? 0) + minutes);
  }
  const shown = [...weeks].slice(-FOCUS_BOARD_WEEKS);
  return shown
    .map(([start, minutes], index) => {
      const current = index === shown.length - 1;
      const key = new Date(start * DAY_MS).toISOString().slice(0, 10);
      const end = new Date((start + 6) * DAY_MS).toISOString().slice(0, 10);
      return {
        key,
        label: current ? "Tuần này" : `${shortDate(key)} – ${shortDate(end)}`,
        minutes,
        current,
      };
    })
    .reverse();
}

export function focusTotalText(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} phút`;
  return rest === 0 ? `${hours} giờ` : `${hours} giờ ${rest} phút`;
}
