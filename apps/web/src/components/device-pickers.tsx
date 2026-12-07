"use client";

import type { DeviceSettings } from "@xom/protocol";
import { Button, Select, Switch } from "@xom/ui";
import { useEffect, useState } from "react";
import type { DeviceLists, DeviceOption } from "#src/lib/device/enumerate-devices.ts";
import { canChooseSpeaker, playTestTone } from "#src/lib/device/play-test-tone.ts";
import styles from "./device-pickers.module.css";
import { Soon } from "./soon.tsx";

const DEFAULT_VALUE = "default";

function optionsOf(list: readonly DeviceOption[]) {
  return [
    { value: DEFAULT_VALUE, label: "Mặc định" },
    ...list.map((device) => ({ value: device.deviceId, label: device.label })),
  ];
}

function selectedOf(list: readonly DeviceOption[], id: string | null): string {
  return id && list.some((device) => device.deviceId === id) ? id : DEFAULT_VALUE;
}

function idOf(value: string): string | null {
  return value === DEFAULT_VALUE ? null : value;
}

export function DevicePickers({
  devices,
  settings,
  onChange,
  blurHint,
}: {
  devices: DeviceLists;
  settings: DeviceSettings;
  onChange: (patch: Partial<DeviceSettings>) => void;
  blurHint?: string;
}) {
  const [canPickSpeaker, setCanPickSpeaker] = useState(true);
  useEffect(() => setCanPickSpeaker(canChooseSpeaker()), []);

  return (
    <>
      <div className={styles.row}>
        <span className={styles.label} aria-hidden="true">
          Camera
        </span>
        <Select
          label="Camera"
          hideLabel
          className={styles.control}
          options={optionsOf(devices.cameras)}
          value={selectedOf(devices.cameras, settings.cameraDeviceId)}
          onValueChange={(value) => onChange({ cameraDeviceId: idOf(value) })}
        />
      </div>
      <div className={styles.row}>
        <span className={styles.label} aria-hidden="true">
          Micro
        </span>
        <Select
          label="Micro"
          hideLabel
          className={styles.control}
          options={optionsOf(devices.microphones)}
          value={selectedOf(devices.microphones, settings.micDeviceId)}
          onValueChange={(value) => onChange({ micDeviceId: idOf(value) })}
        />
      </div>
      <div className={styles.row}>
        <span className={styles.label} aria-hidden="true">
          Loa
        </span>
        <Select
          label="Loa"
          hideLabel
          className={styles.control}
          options={optionsOf(devices.speakers)}
          value={selectedOf(devices.speakers, settings.speakerDeviceId)}
          disabled={!canPickSpeaker}
          onValueChange={(value) => onChange({ speakerDeviceId: idOf(value) })}
        />
        <Button onClick={() => void playTestTone(settings.speakerDeviceId).catch(() => {})}>Thử</Button>
      </div>
      <Soon className={styles.blur}>
        <Switch
          label="Làm mờ nền"
          {...(blurHint ? { hint: blurHint } : {})}
          checked={settings.backgroundBlur !== "off"}
          disabled
        />
      </Soon>
    </>
  );
}
