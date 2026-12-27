"use client";

import { DAY_MS } from "@xom/core/rules/time";
import { dayName, monthDays, monthLabel, startOfWeek } from "#src/lib/calendar/week.ts";
import styles from "./month-grid.module.css";

const WEEKDAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;

export function MonthGrid({
  selected,
  today,
  eventDays,
  onSelect,
}: {
  selected: string;
  today: string;
  eventDays: ReadonlySet<string>;
  onSelect: (day: string) => void;
}) {
  const days = monthDays(selected);
  const first = days[0] ?? selected;
  const leadingCells = (Date.parse(first) - Date.parse(startOfWeek(first))) / DAY_MS;

  return (
    <section className={styles.grid} aria-label={monthLabel(selected)}>
      {WEEKDAY_LABELS.map((label) => (
        <span key={label} className={styles.weekday} aria-hidden="true">
          {label}
        </span>
      ))}
      {days.map((day) => {
        const hasEvents = eventDays.has(day);
        return (
          <button
            key={day}
            type="button"
            className={styles.day}
            style={day === first ? { gridColumnStart: leadingCells + 1 } : undefined}
            aria-label={`${dayName(day)}${hasEvents ? ", có sự kiện" : ""}`}
            aria-current={day === today ? "date" : undefined}
            aria-pressed={day === selected}
            data-has-events={hasEvents ? "" : undefined}
            onClick={() => onSelect(day)}
          >
            {Number(day.slice(8))}
          </button>
        );
      })}
    </section>
  );
}
