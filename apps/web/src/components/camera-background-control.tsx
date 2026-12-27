"use client";

import { CAMERA_BACKGROUND_IMAGES, type DeviceSettings } from "@xom/protocol";
import { SegmentedControl, Select, Switch } from "@xom/ui";
import { useCameraBackgroundStop } from "#src/hooks/use-camera-background-stop.ts";
import {
  CAMERA_BACKGROUND_NAMES,
  CAMERA_BACKGROUND_STOP_TEXT,
  cameraBackgroundStop,
} from "#src/lib/media/camera-background.ts";
import styles from "./camera-background-control.module.css";

const NO_IMAGE = "none";

interface ControlProps {
  settings: DeviceSettings;
  onChange: (patch: Partial<DeviceSettings>) => void;
}

export function BackgroundBlurControl({
  settings,
  onChange,
  hint,
  hideLabel,
}: ControlProps & { hint?: string; hideLabel?: boolean }) {
  const stop = useCameraBackgroundStop();
  const on = settings.backgroundBlur !== "off";
  const text = stop ? CAMERA_BACKGROUND_STOP_TEXT[stop] : hint;

  return (
    <div className={hideLabel ? `${styles.blur} ${styles.compact}` : styles.blur}>
      <Switch
        label="Làm mờ nền"
        {...(hideLabel ? { hideLabel } : {})}
        {...(text && !hideLabel ? { hint: text } : {})}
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
    </div>
  );
}

export function BackgroundImageControl({
  settings,
  onChange,
  className,
}: ControlProps & { className?: string }) {
  const stop = useCameraBackgroundStop();
  return (
    <Select
      label="Ảnh nền"
      hideLabel
      {...(className ? { className } : {})}
      disabled={stop === "too_slow" || stop === "unsupported"}
      options={[
        { value: NO_IMAGE, label: "Không dùng" },
        ...CAMERA_BACKGROUND_IMAGES.map((key) => ({ value: key, label: CAMERA_BACKGROUND_NAMES[key] })),
      ]}
      value={settings.backgroundImage?.slice("image:".length) ?? NO_IMAGE}
      onValueChange={(value) => {
        const key = CAMERA_BACKGROUND_IMAGES.find((image) => image === value);
        cameraBackgroundStop.clear();
        onChange(
          key ? { backgroundImage: `image:${key}`, backgroundBlur: "off" } : { backgroundImage: null },
        );
      }}
    />
  );
}
