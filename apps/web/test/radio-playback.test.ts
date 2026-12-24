import { expect, test } from "bun:test";
import { COFFEE_STATION } from "@xom/core/sim";
import { DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";
import {
  pauseWithoutRadioPlaylist,
  radioDrift,
  radioGain,
  radioOffset,
  radioPosition,
  retryRadioPlaylist,
} from "#src/lib/world/radio-playback.ts";
import { RADIO_STATIONS, stationTracks } from "#src/lib/world/radio-stations.ts";

test("the radio plays at one volume for everyone in its zone and is silent elsewhere", () => {
  expect(radioGain(true, 100, 80, 40)).toBeCloseTo(0.32);
  expect(radioGain(true, 50, 80, 40)).toBeCloseTo(0.16);
  expect(radioGain(false, 100, 80, 40)).toBe(0);
  expect(radioGain(true, 100, 80, 0)).toBe(0);
  expect(
    DeviceSettings.parse({ ...DEFAULT_DEVICE_SETTINGS, radioVolume: undefined, meetingVolume: 65 }),
  ).toMatchObject({ radioVolume: 40, meetingVolume: 65 });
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

test("an unmatched playlist revision pauses old audio until the correct playlist arrives", () => {
  let pauses = 0;
  const player = {
    pause: () => {
      pauses++;
    },
  };
  expect(pauseWithoutRadioPlaylist(player, "new", false)).toBe(true);
  expect(pauses).toBe(1);
  expect(pauseWithoutRadioPlaylist(player, "new", true)).toBe(false);
  expect(pauseWithoutRadioPlaylist(player, undefined, false)).toBe(false);
  expect(pauses).toBe(1);
});

test("playlist loading retries after stale or failed responses and stops on a match", async () => {
  let requests = 0;
  const cancel = retryRadioPlaylist(async () => ++requests === 3, [1, 1, 1, 1]);
  await Bun.sleep(25);
  cancel();
  expect(requests).toBe(3);
});

test("playlist loading stops at the retry budget", async () => {
  let requests = 0;
  const cancel = retryRadioPlaylist(async () => {
    requests++;
    return false;
  }, [1, 1]);
  await Bun.sleep(25);
  cancel();
  expect(requests).toBe(3);
});

test("a context change cancels retries even if the previous request is still in flight", async () => {
  let requests = 0;
  let finish: (ready: boolean) => void = () => {};
  const cancel = retryRadioPlaylist(() => {
    requests++;
    return new Promise<boolean>((resolve) => {
      finish = resolve;
    });
  }, [1, 1]);
  cancel();
  finish(false);
  await Bun.sleep(15);
  expect(requests).toBe(1);
});
