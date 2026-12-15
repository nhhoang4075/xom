import { expect, test } from "bun:test";
import { DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";
import { migrateDeviceSettings } from "#src/lib/media/device-settings.ts";

test("a saved volume becomes the call volume and the master volume starts at 100", () => {
  const { meetingVolume: _call, masterVolume: _master, ...old } = DEFAULT_DEVICE_SETTINGS;
  const parsed = DeviceSettings.parse(migrateDeviceSettings({ ...old, volume: 55 }));
  expect(parsed.meetingVolume).toBe(55);
  expect(parsed.masterVolume).toBe(100);
});

test("settings that already have a call volume are left alone", () => {
  const settings = { ...DEFAULT_DEVICE_SETTINGS, meetingVolume: 20 };
  expect(migrateDeviceSettings(settings)).toBe(settings);
});
