import { expect, test } from "bun:test";
import { DEFAULT_DEVICE_SETTINGS, DeviceSettings } from "@xom/protocol";
import {
  DEFAULT_RADIO_VIDEO_ID,
  radioDrift,
  radioErrorText,
  radioGain,
  radioOffset,
  radioVideoId,
  youtubeVideoId,
} from "#src/lib/world/radio-playback.ts";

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

test("the radio reads the video id from the usual YouTube link forms", () => {
  const id = "dQw4w9WgXcQ";
  expect(youtubeVideoId(`https://www.youtube.com/watch?v=${id}&t=30s`)).toBe(id);
  expect(youtubeVideoId(`https://youtu.be/${id}?si=abc`)).toBe(id);
  expect(youtubeVideoId(`https://m.youtube.com/watch?v=${id}`)).toBe(id);
  expect(youtubeVideoId(`https://music.youtube.com/watch?v=${id}`)).toBe(id);
  expect(youtubeVideoId(`https://www.youtube.com/embed/${id}`)).toBe(id);
  expect(youtubeVideoId(`https://www.youtube-nocookie.com/embed/${id}`)).toBe(id);
  expect(youtubeVideoId(`https://www.youtube.com/live/${id}`)).toBe(id);
  expect(youtubeVideoId(` ${id} `)).toBe(id);
});

test("a missing or foreign link leaves the radio without a video", () => {
  expect(youtubeVideoId(undefined)).toBeNull();
  expect(youtubeVideoId("")).toBeNull();
  expect(youtubeVideoId("https://example.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  expect(youtubeVideoId("https://www.youtube.com/watch?v=short")).toBeNull();
  expect(youtubeVideoId("javascript:alert(1)")).toBeNull();
  expect(youtubeVideoId("https://www.youtube.com/playlist?list=PL123")).toBeNull();
});

test("an embed refused by the video owner gets its own message", () => {
  expect(radioErrorText(150)).toBe("Video nhạc không cho phát ngoài YouTube");
  expect(radioErrorText(101)).toBe("Video nhạc không cho phát ngoài YouTube");
  expect(radioErrorText(100)).toBe("Không tìm thấy video nhạc");
  expect(radioErrorText("load")).toBe("Không tải được nhạc");
});

test("the radio plays the default video until the deployment sets another link", () => {
  expect(DEFAULT_RADIO_VIDEO_ID).toBe("9kzE8isXlQY");
  expect(radioVideoId(undefined)).toBe(DEFAULT_RADIO_VIDEO_ID);
  expect(radioVideoId("  ")).toBe(DEFAULT_RADIO_VIDEO_ID);
  expect(radioVideoId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
  expect(radioVideoId("https://example.com/song")).toBeNull();
});
