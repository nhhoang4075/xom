import type { DeviceOption } from "#src/lib/device/enumerate-devices.ts";

export const DEFAULT_DEVICE_VALUE = "default";

export function deviceOptions(list: readonly DeviceOption[]) {
  return [
    { value: DEFAULT_DEVICE_VALUE, label: "Mặc định" },
    ...list.map((device) => ({ value: device.deviceId, label: device.label })),
  ];
}

export function selectedDevice(list: readonly DeviceOption[], id: string | null): string {
  return id && list.some((device) => device.deviceId === id) ? id : DEFAULT_DEVICE_VALUE;
}

export function deviceIdOf(value: string): string | null {
  return value === DEFAULT_DEVICE_VALUE ? null : value;
}
