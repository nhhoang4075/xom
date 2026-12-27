"use client";

import { SegmentedControl, Select, Switch } from "@xom/ui";
import { BackgroundBlurControl, BackgroundImageControl } from "#src/components/camera-background-control.tsx";
import { SendQualityControl } from "#src/components/send-quality-control.tsx";
import { VolumeControls } from "#src/components/volume-controls.tsx";
import { useCameraBackgroundStop } from "#src/hooks/use-camera-background-stop.ts";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useMediaDevices } from "#src/hooks/use-media-devices.ts";
import { usePhone } from "#src/hooks/use-media-query.ts";
import { deviceIdOf, deviceOptions, selectedDevice } from "#src/lib/device/device-select.ts";
import { CAMERA_BACKGROUND_STOP_TEXT } from "#src/lib/media/camera-background.ts";
import { SettingRow } from "./setting-row.tsx";

export function DeviceSection() {
  const [settings, patch] = useDeviceSettings();
  const [devices] = useMediaDevices();
  const phone = usePhone();
  const backgroundStop = useCameraBackgroundStop();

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
      <SettingRow title="Âm lượng" hint="Kéo hiệu ứng về 0 để tắt tiếng ping và các âm báo." control="action">
        <VolumeControls />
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
      <SettingRow
        title="Bỏ qua kiểm tra thiết bị"
        hint="Vào thẳng xóm trên thiết bị này, không hỏi lại."
        control="switch"
      >
        <Switch
          label="Bỏ qua kiểm tra thiết bị"
          hideLabel
          checked={settings.skipPrejoin}
          onCheckedChange={(skipPrejoin) => patch({ skipPrejoin })}
        />
      </SettingRow>
      {phone ? null : (
        <>
          <SettingRow
            title="Làm mờ nền"
            hint={
              backgroundStop
                ? CAMERA_BACKGROUND_STOP_TEXT[backgroundStop]
                : "Làm mờ phía sau bạn khi bật camera."
            }
            control={settings.backgroundBlur === "off" ? "switch" : "segmented"}
          >
            <BackgroundBlurControl settings={settings} onChange={patch} hideLabel />
          </SettingRow>
          <SettingRow title="Ảnh nền" hint="Thay phía sau bạn bằng một ảnh." control="select">
            <BackgroundImageControl settings={settings} onChange={patch} />
          </SettingRow>
        </>
      )}
      <SettingRow
        title="Chất lượng gửi đi"
        hint="Mục Cao chỉ hiện trong cuộc gọi khi mạng đủ tốt, và tốn pin và dữ liệu hơn."
        control="segmented"
      >
        <SendQualityControl
          network="unknown"
          value={settings.videoSend}
          onChange={(videoSend) => patch({ videoSend })}
        />
      </SettingRow>
      <SettingRow title="Chất lượng nhận về" control="segmented">
        <SegmentedControl
          label="Chất lượng nhận về"
          value={settings.videoReceive}
          onValueChange={(videoReceive) => patch({ videoReceive })}
          options={[
            { value: "auto", label: "Tự động" },
            { value: "data_saver", label: "Tiết kiệm" },
            { value: "audio_only", label: "Chỉ âm thanh" },
          ]}
        />
      </SettingRow>
    </>
  );
}
