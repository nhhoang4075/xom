import { DEFAULT_DEVICE_SETTINGS, DEVICE_SETTINGS_STORAGE_KEY, DeviceSettings } from "@xom/protocol";
import { z } from "zod";
import { createStoredState } from "#src/lib/stored-state.ts";

export function migrateDeviceSettings(raw: unknown): unknown {
  if (typeof raw !== "object" || raw === null || !("volume" in raw) || "meetingVolume" in raw) return raw;
  const { volume, ...rest } = raw as Record<string, unknown>;
  return { ...rest, meetingVolume: volume };
}

export const deviceSettingsStore = createStoredState({
  key: DEVICE_SETTINGS_STORAGE_KEY,
  schema: z.preprocess(migrateDeviceSettings, DeviceSettings) as z.ZodType<DeviceSettings>,
  fallback: DEFAULT_DEVICE_SETTINGS,
});
