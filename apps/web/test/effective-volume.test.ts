import { expect, test } from "bun:test";
import { effectiveEffectsVolume, effectiveRadioVolume } from "#src/lib/world/effective-volume.ts";

test("the master volume scales the effect and radio levels", () => {
  expect(effectiveEffectsVolume({ masterVolume: 50, radioVolume: 40, effectsVolume: 60 })).toBe(30);
  expect(effectiveRadioVolume({ masterVolume: 50, radioVolume: 40, effectsVolume: 60 })).toBe(20);
  expect(effectiveEffectsVolume({ masterVolume: 0, radioVolume: 40, effectsVolume: 60 })).toBe(0);
  expect(effectiveRadioVolume({ masterVolume: 100, radioVolume: 40, effectsVolume: 60 })).toBe(40);
});
