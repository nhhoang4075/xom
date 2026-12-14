"use client";

import { useId } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import styles from "./volume-controls.module.css";

const CONTROLS = [
  { key: "volume", label: "Cuộc gọi" },
  { key: "radioVolume", label: "Radio" },
  { key: "effectsVolume", label: "Hiệu ứng" },
] as const;

export function VolumeControls() {
  const [settings, patch] = useDeviceSettings();
  const base = useId();
  return (
    <div className={styles.list}>
      {CONTROLS.map(({ key, label }) => (
        <div key={key} className={styles.row}>
          <label htmlFor={`${base}-${key}`} className={styles.label}>
            {label}
          </label>
          <input
            id={`${base}-${key}`}
            type="range"
            min={0}
            max={100}
            value={settings[key]}
            className={styles.slider}
            onChange={(event) => patch({ [key]: Number(event.target.value) })}
          />
          <span className={styles.value}>{settings[key]}</span>
        </div>
      ))}
    </div>
  );
}
