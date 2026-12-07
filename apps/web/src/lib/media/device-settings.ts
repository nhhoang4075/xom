import { DEFAULT_DEVICE_SETTINGS, DEVICE_SETTINGS_STORAGE_KEY, DeviceSettings } from "@xom/protocol";
import { createStoredState } from "#src/lib/stored-state.ts";

export const deviceSettingsStore = createStoredState({
  key: DEVICE_SETTINGS_STORAGE_KEY,
  schema: DeviceSettings,
  fallback: DEFAULT_DEVICE_SETTINGS,
});
