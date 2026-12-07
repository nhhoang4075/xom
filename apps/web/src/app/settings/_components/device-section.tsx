"use client";

import { SegmentedControl, Select, Switch } from "@xom/ui";
import { Soon } from "#src/components/soon.tsx";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useMediaDevices } from "#src/hooks/use-media-devices.ts";
import { deviceIdOf, deviceOptions, selectedDevice } from "#src/lib/device/device-select.ts";
import { SettingRow } from "./setting-row.tsx";

export function DeviceSection() {
  const [settings, patch] = useDeviceSettings();
  const [devices] = useMediaDevices();

  return (
    <>
      <SettingRow title="Camera" control="select">
        <Select
          label="Camera"
          hideLabel
          options={deviceOptions(devices.cameras)}
          value={selectedDevice(devices.cameras, settings.cameraDeviceId)}
          onValueChange={(value) => patch({ cameraDeviceId: deviceIdOf(value) })}
        />
      </SettingRow>
      <SettingRow title="Micro" control="select">
        <Select
          label="Micro"
          hideLabel
          options={deviceOptions(devices.microphones)}
          value={selectedDevice(devices.microphones, settings.micDeviceId)}
          onValueChange={(value) => patch({ micDeviceId: deviceIdOf(value) })}
        />
      </SettingRow>
      <SettingRow title="Loa" control="select">
        <Select
          label="Loa"
          hideLabel
          options={deviceOptions(devices.speakers)}
          value={selectedDevice(devices.speakers, settings.speakerDeviceId)}
          onValueChange={(value) => patch({ speakerDeviceId: deviceIdOf(value) })}
        />
      </SettingRow>
      <SettingRow title="Làm mờ nền" hint="Làm mờ phía sau bạn khi bật camera." control="switch">
        <Soon>
          <Switch label="Làm mờ nền" hideLabel checked={false} disabled />
        </Soon>
      </SettingRow>
      <SettingRow title="Chất lượng gửi đi" control="segmented">
        <Soon>
          <SegmentedControl
            label="Chất lượng gửi đi"
            value={settings.videoSend}
            disabled
            options={[
              { value: "auto", label: "Tự động" },
              { value: "saver", label: "Tiết kiệm" },
              { value: "standard", label: "Chuẩn" },
              { value: "high", label: "Cao" },
            ]}
          />
        </Soon>
      </SettingRow>
      <SettingRow title="Chất lượng nhận về" control="segmented">
        <SegmentedControl
          label="Chất lượng nhận về"
          value={settings.videoReceive}
          onValueChange={(videoReceive) => patch({ videoReceive })}
          options={[
            { value: "auto", label: "Tự động" },
            { value: "data_saver", label: "Tiết kiệm dữ liệu", disabled: true },
            { value: "audio_only", label: "Chỉ âm thanh" },
          ]}
        />
      </SettingRow>
    </>
  );
}
