"use client";

import { Badge, Button, Dialog, SegmentedControl, Switch } from "@xom/ui";
import { DevicePickers } from "#src/components/device-pickers.tsx";
import { SendQualityControl } from "#src/components/send-quality-control.tsx";
import { VolumeControls } from "#src/components/volume-controls.tsx";
import { useDeviceSettings } from "#src/hooks/use-device-settings.ts";
import { useMediaDevices } from "#src/hooks/use-media-devices.ts";
import { useMedia } from "#src/providers/use-media.ts";
import styles from "./device-settings-dialog.module.css";

export function DeviceSettingsDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [settings, patch] = useDeviceSettings();
  const [devices] = useMediaDevices();
  const { network } = useMedia();

  return (
    <Dialog
      title="Cài đặt thiết bị"
      size="wide"
      open={open}
      onOpenChange={onOpenChange}
      actions={
        <Button variant="primary" onClick={() => onOpenChange(false)}>
          Xong
        </Button>
      }
    >
      <div className={styles.body}>
        <Badge className={styles.scope}>Chỉ trên thiết bị này</Badge>
        <DevicePickers devices={devices} settings={settings} onChange={patch} />
        <hr className={styles.rule} />
        <div className={styles.group}>
          <Switch
            label="Bỏ qua kiểm tra thiết bị"
            checked={settings.skipPrejoin}
            onCheckedChange={(skipPrejoin) => patch({ skipPrejoin })}
          />
          <p className={styles.hint}>Vào thẳng xóm trên thiết bị này, không hỏi lại.</p>
        </div>
        <div className={styles.group}>
          <span className={styles.label}>Chất lượng gửi đi</span>
          <SendQualityControl
            network={network}
            value={settings.videoSend}
            onChange={(videoSend) => patch({ videoSend })}
          />
          <p className={styles.hint}>
            {network === "good"
              ? '"Cao" tốn pin và dữ liệu hơn.'
              : '"Cao" chỉ hiện khi mạng đủ tốt, và tốn pin và dữ liệu hơn.'}
          </p>
        </div>
        <div className={styles.group}>
          <span className={styles.label}>Chất lượng nhận về</span>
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
        </div>
        <div className={styles.group}>
          <span className={styles.label}>Chia sẻ màn hình</span>
          <SegmentedControl
            label="Chia sẻ màn hình"
            value={settings.screenShareMode}
            onValueChange={(screenShareMode) => patch({ screenShareMode })}
            options={[
              { value: "text", label: "Ưu tiên độ nét" },
              { value: "video", label: "Ưu tiên độ mượt" },
            ]}
          />
        </div>
        <div className={styles.group}>
          <span className={styles.label}>Âm lượng</span>
          <VolumeControls />
        </div>
      </div>
    </Dialog>
  );
}
