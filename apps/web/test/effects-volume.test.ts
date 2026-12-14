import { expect, test } from "bun:test";
import { DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";

test("settings saved before the effects volume existed get 60 and the range is 0 to 100", () => {
  expect(DeviceSettings.parse({ ...DEFAULT_DEVICE_SETTINGS, effectsVolume: undefined })).toMatchObject({
    effectsVolume: 60,
  });
  expect(DeviceSettings.safeParse({ ...DEFAULT_DEVICE_SETTINGS, effectsVolume: 0 }).success).toBe(true);
  expect(DeviceSettings.safeParse({ ...DEFAULT_DEVICE_SETTINGS, effectsVolume: 101 }).success).toBe(false);
});
