"use client";

import type { DeviceSettings } from "@xom/protocol";
import { Button, Select } from "@xom/ui";
import { useEffect, useState } from "react";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { deviceIdOf, deviceOptions, selectedDevice } from "#src/lib/device/device-select.ts";
import type { DeviceLists } from "#src/lib/device/enumerate-devices.ts";
import { canChooseSpeaker, playTestTone } from "#src/lib/device/play-test-tone.ts";
import { BackgroundBlurControl, BackgroundImageControl } from "./camera-background-control.tsx";
import styles from "./device-pickers.module.css";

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
  const phone = usePhone();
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
      {phone ? null : (
        <>
          <BackgroundBlurControl
            settings={settings}
            onChange={onChange}
            {...(blurHint ? { hint: blurHint } : {})}
          />
          <div className={styles.row}>
            <span className={styles.label} aria-hidden="true">
              Ảnh nền
            </span>
            <BackgroundImageControl settings={settings} onChange={onChange} className={styles.control} />
          </div>
        </>
      )}
    </>
  );
}
