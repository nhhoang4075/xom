export interface DeviceOption {
  deviceId: string;
  label: string;
}

export interface DeviceLists {
  cameras: DeviceOption[];
  microphones: DeviceOption[];
  speakers: DeviceOption[];
}

export const NO_DEVICES: DeviceLists = { cameras: [], microphones: [], speakers: [] };

const FALLBACK_LABELS = { videoinput: "Camera", audioinput: "Micro", audiooutput: "Loa" } as const;

export function groupDevices(devices: readonly MediaDeviceInfo[]): DeviceLists {
  const lists: DeviceLists = { cameras: [], microphones: [], speakers: [] };
  const target = { videoinput: lists.cameras, audioinput: lists.microphones, audiooutput: lists.speakers };
  for (const device of devices) {
    if (device.kind === "audioinput" || device.kind === "videoinput" || device.kind === "audiooutput") {
      const list = target[device.kind];
      if (device.deviceId === "default" || device.deviceId === "") continue;
      list.push({
        deviceId: device.deviceId,
        label: device.label || `${FALLBACK_LABELS[device.kind]} ${list.length + 1}`,
      });
    }
  }
  return lists;
}

export async function listDevices(): Promise<DeviceLists> {
  if (!navigator.mediaDevices?.enumerateDevices) return NO_DEVICES;
  return groupDevices(await navigator.mediaDevices.enumerateDevices());
}
