"use client";

import type { CSSProperties } from "react";
import styles from "./volume-slider.module.css";

export function VolumeSlider({
  id,
  value,
  onChange,
  className,
  label,
}: {
  id?: string;
  value: number;
  onChange: (value: number) => void;
  className?: string;
  label?: string;
}) {
  const safe = Math.min(100, Math.max(0, value));
  return (
    <input
      id={id}
      type="range"
      min={0}
      max={100}
      value={safe}
      aria-label={label}
      className={className ? `${styles.range} ${className}` : styles.range}
      style={{ "--at": `${safe}%` } as CSSProperties}
      onChange={(event) => onChange(Number(event.currentTarget.value))}
    />
  );
}
