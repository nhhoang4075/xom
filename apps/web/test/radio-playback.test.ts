import { expect, test } from "bun:test";
import { COFFEE_STATION } from "@xom/core/sim";
import { DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";
import { radioDrift, radioGain, radioOffset, radioPosition } from "#src/lib/world/radio-playback.ts";
import { RADIO_STATIONS, stationTracks } from "#src/lib/world/radio-stations.ts";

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

test("the playlist position walks through the tracks and loops back to the first", () => {
  expect(radioPosition(1_000 + 5_000, 1_000, [10, 20])).toEqual({ index: 0, time: 5 });
  expect(radioPosition(1_000 + 12_500, 1_000, [10, 20])?.index).toBe(1);
  expect(radioPosition(1_000 + 12_500, 1_000, [10, 20])?.time).toBeCloseTo(2.5);
  expect(radioPosition(1_000 + 31_000, 1_000, [10, 20])?.index).toBe(0);
  expect(radioPosition(1_000 + 31_000, 1_000, [10, 20])?.time).toBeCloseTo(1);
  expect(radioPosition(500, 1_000, [10, 20])).toEqual({ index: 0, time: 0 });
  expect(radioPosition(5_000, 1_000, [])).toBeNull();
});

test("every radio track has credits and a real file at its hashed path", async () => {
  for (const tracks of Object.values(RADIO_STATIONS))
    for (const track of tracks) {
      expect(track.sourceUrl).toStartWith("https://pixabay.com/music/");
      expect(track.durationSeconds).toBeGreaterThan(0);
      expect(track.file).toMatch(/^\/audio\/radio\/[0-9a-f]{16}\.mp3$/);
      const audio = Bun.file(new URL(`../public${track.file}`, import.meta.url));
      expect(await audio.exists()).toBe(true);
      const sha = new Bun.CryptoHasher("sha256").update(await audio.arrayBuffer()).digest("hex");
      expect(track.file).toBe(`/audio/radio/${sha.slice(0, 16)}.mp3`);
    }
  const coffee = RADIO_STATIONS[COFFEE_STATION] ?? [];
  expect(coffee.map(({ title, author }) => ({ title, author }))).toEqual([
    { title: "Chill Lofi", author: "ZephiraMusic" },
  ]);
  expect(stationTracks(COFFEE_STATION)).toEqual([...coffee]);
  expect(stationTracks("missing")).toEqual([]);
});
