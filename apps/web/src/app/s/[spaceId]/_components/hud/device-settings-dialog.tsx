"use client";

import { Badge, Button, Dialog, SegmentedControl } from "@xom/ui";
import { Film, Type } from "lucide-react";
import { DevicePickers } from "#src/components/device-pickers.tsx";
import { SendQualityControl } from "#src/components/send-quality-control.tsx";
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
              { value: "text", label: "Ưu tiên độ nét", icon: Type },
              { value: "video", label: "Ưu tiên độ mượt", icon: Film },
            ]}
          />
        </div>
        <div className={styles.volume}>
          <label htmlFor="device-volume" className={styles.label}>
            Âm lượng
          </label>
          <input
            id="device-volume"
            type="range"
            min={0}
            max={100}
            value={settings.volume}
            className={styles.slider}
            onChange={(e) => patch({ volume: Number(e.target.value) })}
          />
          <span className={styles.value}>{settings.volume}</span>
        </div>
        <div className={styles.volume}>
          <label htmlFor="device-radio-volume" className={styles.label}>
            Âm lượng radio
          </label>
          <input
            id="device-radio-volume"
            type="range"
            min={0}
            max={100}
            value={settings.radioVolume}
            className={styles.slider}
            onChange={(e) => patch({ radioVolume: Number(e.target.value) })}
          />
          <span className={styles.value}>{settings.radioVolume}</span>
        </div>
      </div>
    </Dialog>
  );
}
