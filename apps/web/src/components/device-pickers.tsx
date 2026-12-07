"use client";

import type { DeviceSettings } from "@xom/protocol";
import { Button, Select, Switch } from "@xom/ui";
import { useEffect, useState } from "react";
import { deviceIdOf, deviceOptions, selectedDevice } from "#src/lib/device/device-select.ts";
import type { DeviceLists } from "#src/lib/device/enumerate-devices.ts";
import { canChooseSpeaker, playTestTone } from "#src/lib/device/play-test-tone.ts";
import styles from "./device-pickers.module.css";
import { Soon } from "./soon.tsx";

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
          options={deviceOptions(devices.cameras)}
          value={selectedDevice(devices.cameras, settings.cameraDeviceId)}
          onValueChange={(value) => onChange({ cameraDeviceId: deviceIdOf(value) })}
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
          options={deviceOptions(devices.microphones)}
          value={selectedDevice(devices.microphones, settings.micDeviceId)}
          onValueChange={(value) => onChange({ micDeviceId: deviceIdOf(value) })}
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
          options={deviceOptions(devices.speakers)}
          value={selectedDevice(devices.speakers, settings.speakerDeviceId)}
          disabled={!canPickSpeaker}
          onValueChange={(value) => onChange({ speakerDeviceId: deviceIdOf(value) })}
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
