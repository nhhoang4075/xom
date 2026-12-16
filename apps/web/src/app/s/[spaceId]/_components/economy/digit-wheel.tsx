"use client";

import { ChevronDown, ChevronUp } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, useRef, useState, type WheelEvent } from "react";
import styles from "./digit-wheel.module.css";

const CELL = 36;
const SLIVER = 18;

export function DigitWheel({
  digit,
  label,
  disabled,
  onStep,
}: {
  digit: number;
  label: string;
  disabled?: boolean;
  onStep: (step: number) => void;
}) {
  const [offset, setOffset] = useState(0);
  const drag = useRef<{ y: number; carry: number } | null>(null);
  const cells = [(digit + 9) % 10, digit, (digit + 1) % 10];

  function move(event: PointerEvent<HTMLDivElement>) {
    if (!drag.current) return;
    drag.current.carry += event.clientY - drag.current.y;
    drag.current.y = event.clientY;
    const steps = Math.trunc(drag.current.carry / CELL);
    if (steps !== 0) {
      onStep(-steps);
      drag.current.carry -= steps * CELL;
    }
    setOffset(drag.current.carry);
  }

  function end() {
    drag.current = null;
    setOffset(0);
  }

  function key(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    onStep(event.key === "ArrowUp" ? 1 : -1);
  }

  function scroll(event: WheelEvent<HTMLDivElement>) {
    if (disabled || event.deltaY === 0) return;
    onStep(event.deltaY < 0 ? 1 : -1);
  }

  return (
    <div className={styles.column}>
      <button
        type="button"
        className={styles.arrow}
        tabIndex={-1}
        aria-label={`Tăng ${label.toLowerCase()}`}
        disabled={disabled}
        onClick={() => onStep(1)}
      >
        <ChevronUp size={20} aria-hidden="true" />
      </button>
      {/* biome-ignore lint/a11y/useSemanticElements: a vertical drag wheel has no native equivalent */}
      <div
        className={styles.wheel}
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={9}
        aria-valuenow={digit}
        aria-disabled={disabled || undefined}
        onKeyDown={disabled ? undefined : key}
        onWheel={scroll}
        onPointerDown={(event) => {
          if (disabled) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { y: event.clientY, carry: 0 };
        }}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <div
          className={styles.strip}
          style={{ transform: `translateY(${offset - (CELL - SLIVER)}px)` }}
          data-dragging={offset !== 0 || undefined}
          aria-hidden="true"
        >
          {cells.map((value, index) => (
            <span
              key={`${index === 1 ? "now" : index === 0 ? "above" : "below"}`}
              className={styles.cell}
              data-now={index === 1 || undefined}
            >
              {value}
            </span>
          ))}
        </div>
      </div>
      <button
        type="button"
        className={styles.arrow}
        tabIndex={-1}
        aria-label={`Giảm ${label.toLowerCase()}`}
        disabled={disabled}
        onClick={() => onStep(-1)}
      >
        <ChevronDown size={20} aria-hidden="true" />
      </button>
    </div>
  );
}
