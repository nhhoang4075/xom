import { expect, test } from "bun:test";
import { DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";
import { radioDrift, radioGain, radioOffset } from "#src/lib/world/radio-playback.ts";

test("the radio uses per-device gain and fades to silence at eight tiles", () => {
  expect(radioGain(0, 100, 80, 40)).toBeCloseTo(0.32);
  expect(radioGain(4 * 32, 100, 80, 40)).toBeCloseTo(0.16);
  expect(radioGain(8 * 32, 100, 80, 40)).toBe(0);
  expect(radioGain(Infinity, 100, 80, 40)).toBe(0);
  expect(radioGain(0, 100, 80, 0)).toBe(0);
  expect(
    DeviceSettings.parse({ ...DEFAULT_DEVICE_SETTINGS, radioVolume: undefined, volume: 65 }),
  ).toMatchObject({ radioVolume: 40, volume: 65 });
});

test("a late listener uses the shared clock and small drift across a loop boundary does not seek", () => {
  expect(radioOffset(15_200, 1_000, 10)).toBeCloseTo(4.2);
  expect(radioOffset(800, 1_000, 10)).toBe(0);
  expect(radioDrift(9.9, 0.05, 10)).toBeCloseTo(0.15);
  expect(radioDrift(6.5, 4.2, 10)).toBeCloseTo(2.3);
});
