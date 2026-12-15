import type { DeviceSettings } from "@xom/protocol";

type Levels = Pick<DeviceSettings, "masterVolume" | "radioVolume" | "effectsVolume">;

export function effectiveEffectsVolume(settings: Levels): number {
  return (settings.effectsVolume * settings.masterVolume) / 100;
}

export function effectiveRadioVolume(settings: Levels): number {
  return (settings.radioVolume * settings.masterVolume) / 100;
}
