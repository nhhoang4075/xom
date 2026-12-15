"use client";

import { useId } from "react";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import styles from "./volume-controls.module.css";
import { VolumeSlider } from "./volume-slider.tsx";

const CONTROLS = [
  { key: "masterVolume", label: "Âm lượng tổng" },
  { key: "meetingVolume", label: "Cuộc gọi" },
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
          <VolumeSlider
            id={`${base}-${key}`}
            value={settings[key]}
            className={styles.slider}
            onChange={(next) => patch({ [key]: next })}
          />
          <span className={styles.value}>{settings[key]}</span>
        </div>
      ))}
    </div>
  );
}
