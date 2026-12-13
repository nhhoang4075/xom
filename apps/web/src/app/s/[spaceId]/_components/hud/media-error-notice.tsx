"use client";

import { Button, Icon } from "@xom/ui";
import { MicOff, MonitorOff } from "lucide-react";
import { useMedia } from "#src/providers/use-media.ts";
import surface from "./hud-surface.module.css";
import styles from "./media-error-notice.module.css";

type Device = "microphone" | "camera" | "speaker" | "screen";

const NAMES: Record<Device, string> = {
  microphone: "micro",
  camera: "camera",
  speaker: "loa",
  screen: "chia sẻ màn hình",
};

const REASONS = {
  permission_denied: (name: string) => `Trình duyệt đang chặn ${name}.`,
  device_missing: (name: string) => `Không tìm thấy ${name}.`,
  device_in_use: (name: string) => `Ứng dụng khác đang dùng ${name}.`,
  connection_failed: (name: string) => `Không dùng được ${name}.`,
} as const;

export function MediaErrorNotice() {
  const { errors, clearError } = useMedia();
  const error = errors.find((item): item is typeof item & { kind: Device } => item.kind !== "room");
  if (!error) return null;

  return (
    <div className={`${surface.surface} ${styles.notice}`} role="alert">
      <Icon icon={error.kind === "screen" ? MonitorOff : MicOff} size={16} />
      <span>{REASONS[error.code](NAMES[error.kind])}</span>
      <Button size="sm" shape="pill" onClick={() => clearError(error.kind)}>
        Đóng
      </Button>
    </div>
  );
}
