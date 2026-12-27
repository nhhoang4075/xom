import { expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { CAMERA_BACKGROUND_IMAGES, DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";
import {
  CAMERA_BACKGROUND_STOP_TEXT,
  cameraBackgroundOf,
  cameraBackgroundStop,
  stopCameraBackground,
} from "#src/lib/media/camera-background.ts";
import { deviceSettingsStore } from "#src/lib/media/device-settings.ts";

test("the background is off by default and in settings saved before the image existed", () => {
  const { backgroundImage: _image, ...old } = DEFAULT_DEVICE_SETTINGS;
  expect(DeviceSettings.parse(old).backgroundImage).toBeNull();
  expect(cameraBackgroundOf(DEFAULT_DEVICE_SETTINGS)).toBeNull();
});

test("every image key has a file and an unknown key is refused", () => {
  for (const key of CAMERA_BACKGROUND_IMAGES) {
    const { backgroundImage } = DeviceSettings.parse({
      ...DEFAULT_DEVICE_SETTINGS,
      backgroundImage: `image:${key}`,
    });
    const background = cameraBackgroundOf({ backgroundBlur: "off", backgroundImage });
    if (background?.kind !== "image") throw new Error("expected an image");
    expect(existsSync(`${import.meta.dir}/../public${background.url}`)).toBe(true);
  }
  const unknown = { ...DEFAULT_DEVICE_SETTINGS, backgroundImage: "image:https://example.com" };
  expect(DeviceSettings.safeParse(unknown).success).toBe(false);
});

test("a machine that is too slow turns the background off and keeps the reason", () => {
  deviceSettingsStore.set({ ...DEFAULT_DEVICE_SETTINGS, backgroundBlur: "strong" });
  stopCameraBackground("too_slow");
  expect(cameraBackgroundOf(deviceSettingsStore.get())).toBeNull();
  expect(cameraBackgroundStop.get()).toBe("too_slow");
  expect(CAMERA_BACKGROUND_STOP_TEXT.too_slow).toBe("Máy này chưa đủ mạnh cho làm mờ nền");
  cameraBackgroundStop.clear();
  deviceSettingsStore.set(DEFAULT_DEVICE_SETTINGS);
});
