"use client";

import { dayKey } from "#src/lib/calendar/week.ts";
import styles from "./month-grid.module.css";

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
const WEEKDAY_NAMES = ["Chủ nhật", "Thứ hai", "Thứ ba", "Thứ tư", "Thứ năm", "Thứ sáu", "Thứ bảy"] as const;

export function MonthGrid({
  selected,
  today,
  eventDays,
  onSelect,
}: {
  selected: Date;
  today: Date;
  eventDays: ReadonlySet<string>;
  onSelect: (date: Date) => void;
}) {
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const monthStart = new Date(year, month, 1);
  const leadingCells = (monthStart.getDay() + 6) % 7;
  const dayCount = new Date(year, month + 1, 0).getDate();
  const dates = Array.from({ length: dayCount }, (_, i) => new Date(year, month, i + 1));
  const selectedKey = dayKey(selected);
  const todayKey = dayKey(today);

  return (
    <section className={styles.grid} aria-label={`Tháng ${month + 1} năm ${year}`}>
      {WEEKDAY_LABELS.map((label) => (
        <span key={label} className={styles.weekday} aria-hidden="true">
          {label}
        </span>
      ))}
      {dates.map((date) => {
        const dateKey = dayKey(date);
        const hasEvents = eventDays.has(dateKey);
        return (
          <button
            key={dateKey}
            type="button"
            className={styles.day}
            style={date.getDate() === 1 ? { gridColumnStart: leadingCells + 1 } : undefined}
            aria-label={`${WEEKDAY_NAMES[date.getDay()]}, ngày ${date.getDate()} tháng ${month + 1} năm ${year}${hasEvents ? ", có sự kiện" : ""}`}
            aria-current={dateKey === todayKey ? "date" : undefined}
            aria-pressed={dateKey === selectedKey}
            data-has-events={hasEvents ? "" : undefined}
            onClick={() => onSelect(date)}
          >
            {date.getDate()}
          </button>
        );
      })}
    </section>
  );
}
