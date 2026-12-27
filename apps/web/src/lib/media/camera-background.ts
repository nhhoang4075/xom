import type { CameraBackground, CameraBackgroundStop } from "@xom/core/ports/media-client";
import type { CAMERA_BACKGROUND_IMAGES, DeviceSettings } from "@xom/protocol";
import { deviceSettingsStore } from "#src/lib/media/device-settings.ts";

export const CAMERA_BACKGROUND_NAMES: Record<(typeof CAMERA_BACKGROUND_IMAGES)[number], string> = {
  bright_room: "Phòng sáng",
  sunset: "Hoàng hôn",
  green_hills: "Đồi xanh",
};

export const CAMERA_BACKGROUND_STOP_TEXT: Record<CameraBackgroundStop, string> = {
  too_slow: "Máy này chưa đủ mạnh cho làm mờ nền",
  unsupported: "Trình duyệt này chưa hỗ trợ làm mờ nền",
  load_failed: "Chưa tải được phần làm mờ nền. Bạn thử bật lại nhé.",
};

export function cameraBackgroundUrl(image: NonNullable<DeviceSettings["backgroundImage"]>): string {
  return `/camera-backgrounds/${image.slice("image:".length)}.webp`;
}

export function cameraBackgroundOf(
  settings: Pick<DeviceSettings, "backgroundBlur" | "backgroundImage">,
): CameraBackground | null {
  if (settings.backgroundImage)
    return {
      kind: "image",
      url: cameraBackgroundUrl(settings.backgroundImage),
    };
  return settings.backgroundBlur === "off" ? null : { kind: "blur", level: settings.backgroundBlur };
}

let stopped: CameraBackgroundStop | null = null;
const listeners = new Set<() => void>();

function setStopped(reason: CameraBackgroundStop | null): void {
  if (stopped === reason) return;
  stopped = reason;
  for (const listener of listeners) listener();
}

export const cameraBackgroundStop = {
  get: () => stopped,
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },
  clear: () => setStopped(null),
};

export function stopCameraBackground(reason: CameraBackgroundStop): void {
  deviceSettingsStore.set({ ...deviceSettingsStore.get(), backgroundBlur: "off", backgroundImage: null });
  setStopped(reason);
}
