"use client";

import { Icon, Popover } from "@xom/ui";
import { Clock } from "lucide-react";
import { useId, useLayoutEffect, useRef, useState } from "react";
import styles from "./meetup-time.module.css";

const HOURS = Array.from({ length: 24 }, (_, index) => index);
const MINUTES = Array.from({ length: 60 }, (_, index) => index);

function twoDigits(value: number): string {
  return String(value).padStart(2, "0");
}

function TimeColumn({
  label,
  options,
  selected,
  onChange,
  onPick,
}: {
  label: string;
  options: readonly number[];
  selected: number;
  onChange: (value: number) => void;
  onPick?: () => void;
}) {
  const name = useId();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const container = list.current;
    const item = container?.children.item(selected);
    if (!container || !(item instanceof HTMLElement)) return;
    const observer = new ResizeObserver(() => {
      container.scrollTop = item.offsetTop - (container.clientHeight - item.offsetHeight) / 2;
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [selected]);

  return (
    <fieldset className={styles.column}>
      <legend className={styles.columnLabel}>{label}</legend>
      <div className={styles.options} ref={list}>
        {options.map((option) => (
          <label key={option} className={styles.option}>
            <input
              className={styles.radio}
              type="radio"
              name={name}
              value={option}
              checked={option === selected}
              onChange={() => onChange(option)}
              onClick={(event) => {
                if (event.detail > 0) onPick?.();
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter") onPick?.();
              }}
            />
            <span>{twoDigits(option)}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function MeetupTime({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const hour = Number(value.slice(0, 2));
  const minute = Number(value.slice(3, 5));
  function changeHour(nextHour: number) {
    onChange(`${twoDigits(nextHour)}:${twoDigits(minute)}`);
  }

  function changeMinute(nextMinute: number) {
    onChange(`${twoDigits(hour)}:${twoDigits(nextMinute)}`);
  }

  return (
    <div className={styles.field}>
      <span id={`${id}-label`} className={styles.label}>
        {label}
      </span>
      <Popover
        label="Chọn giờ"
        align="start"
        open={open}
        onOpenChange={setOpen}
        className={styles.popover}
        trigger={
          <button
            type="button"
            className={`xom-select-trigger ${styles.trigger}`}
            aria-labelledby={`${id}-label ${id}-value`}
          >
            <span id={`${id}-value`}>{value}</span>
            <Icon icon={Clock} size={16} />
          </button>
        }
      >
        <div className={styles.columns}>
          <TimeColumn label="Giờ" options={HOURS} selected={hour} onChange={changeHour} />
          <TimeColumn
            label="Phút"
            options={MINUTES}
            selected={minute}
            onChange={changeMinute}
            onPick={() => setOpen(false)}
          />
        </div>
      </Popover>
    </div>
  );
}
