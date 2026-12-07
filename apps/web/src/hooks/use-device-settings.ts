import type { DeviceSettings } from "@xom/protocol";
import { useCallback, useSyncExternalStore } from "react";
import { deviceSettingsStore } from "#src/lib/media/device-settings.ts";

export function useDeviceSettings(): [DeviceSettings, (patch: Partial<DeviceSettings>) => void] {
  const settings = useSyncExternalStore(
    deviceSettingsStore.subscribe,
    deviceSettingsStore.get,
    () => deviceSettingsStore.fallback,
  );
  const patch = useCallback((change: Partial<DeviceSettings>) => {
    deviceSettingsStore.set({ ...deviceSettingsStore.get(), ...change });
  }, []);
  return [settings, patch];
}
