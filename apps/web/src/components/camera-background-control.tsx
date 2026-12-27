"use client";

import { CAMERA_BACKGROUND_IMAGES, type DeviceSettings } from "@xom/protocol";
import { Icon, SegmentedControl, Switch } from "@xom/ui";
import { Ban, Check } from "lucide-react";
import { useId } from "react";
import { useCameraBackgroundStop } from "#src/hooks/use-camera-background-stop.ts";
import {
  CAMERA_BACKGROUND_NAMES,
  CAMERA_BACKGROUND_STOP_TEXT,
  cameraBackgroundStop,
  cameraBackgroundUrl,
} from "#src/lib/media/camera-background.ts";
import styles from "./camera-background-control.module.css";

const backgrounds = [
  { image: null, name: "Không dùng" },
  ...CAMERA_BACKGROUND_IMAGES.map((key) => ({
    image: `image:${key}` as const,
    name: CAMERA_BACKGROUND_NAMES[key],
  })),
];

interface ControlProps {
  settings: DeviceSettings;
  onChange: (patch: Partial<DeviceSettings>) => void;
}

export function BackgroundBlurControl({
  settings,
  onChange,
  hideLabel,
}: ControlProps & { hideLabel?: boolean }) {
  const switchId = useId();
  const stop = useCameraBackgroundStop();
  const on = settings.backgroundBlur !== "off";
  const text = stop ? CAMERA_BACKGROUND_STOP_TEXT[stop] : null;

  return (
    <div className={hideLabel ? `${styles.blur} ${styles.compact}` : styles.blur}>
      {hideLabel ? null : (
        <label className={styles.label} htmlFor={switchId}>
          Làm mờ nền
        </label>
      )}
      <Switch
        id={switchId}
        className={styles.toggle}
        label="Làm mờ nền"
        hideLabel
        checked={on}
        disabled={stop === "too_slow" || stop === "unsupported"}
        onCheckedChange={(checked) => {
          cameraBackgroundStop.clear();
          onChange({ backgroundBlur: checked ? "light" : "off", backgroundImage: null });
        }}
      />
      {on ? (
        <SegmentedControl
          label="Mức làm mờ nền"
          value={settings.backgroundBlur}
          onValueChange={(backgroundBlur) => onChange({ backgroundBlur, backgroundImage: null })}
          options={[
            { value: "light", label: "Nhẹ" },
            { value: "strong", label: "Mạnh" },
          ]}
        />
      ) : null}
      {text && !hideLabel ? (
        <span className={styles.reason} role="status">
          {text}
        </span>
      ) : null}
    </div>
  );
}

export function BackgroundImageControl({
  settings,
  onChange,
  className,
}: ControlProps & { className?: string }) {
  const stop = useCameraBackgroundStop();
  const group = useId();
  return (
    <fieldset
      className={`${styles.images} ${className ?? ""}`}
      aria-label="Ảnh nền"
      disabled={stop === "too_slow" || stop === "unsupported"}
    >
      {backgrounds.map(({ image, name }) => (
        <label key={name} className={styles.choice} title={name}>
          <input
            type="radio"
            name={group}
            aria-label={name}
            value={image ?? "none"}
            checked={settings.backgroundImage === image}
            onChange={() => {
              cameraBackgroundStop.clear();
              onChange(image ? { backgroundImage: image, backgroundBlur: "off" } : { backgroundImage: null });
            }}
          />
          {image ? (
            <span
              className={styles.photo}
              style={{ backgroundImage: `url(${cameraBackgroundUrl(image)})` }}
            />
          ) : (
            <Icon icon={Ban} size={16} />
          )}
          {settings.backgroundImage === image && (
            <span className={styles.check}>
              <Icon icon={Check} size={16} />
            </span>
          )}
        </label>
      ))}
    </fieldset>
  );
}
