import { expect, test } from "bun:test";
import { playDisc } from "#src/lib/media/play-disc.ts";

const sources = {
  aacUrl: "https://example.org/a.m4a",
  url: "https://example.org/a.mp3",
  expiresAt: new Date().toISOString(),
};

function player(supported: boolean, broken = false) {
  const attempts: string[] = [];
  return {
    attempts,
    src: "",
    canPlayType: () => (supported ? ("probably" as const) : ("" as const)),
    async play() {
      attempts.push(this.src);
      if (broken && this.src === sources.aacUrl) throw new Error("Decode failed");
    },
  };
}

test("prefers AAC when supported", async () => {
  const audio = player(true);
  await playDisc(audio, sources, () => true);
  expect(audio.attempts).toEqual([sources.aacUrl]);
});

test("plays MP3 directly for unsupported devices and legacy discs", async () => {
  const audio = player(false);
  await playDisc(audio, sources, () => true);
  expect(audio.attempts).toEqual([sources.url]);
  const legacy = player(true);
  await playDisc(legacy, { url: sources.url, expiresAt: sources.expiresAt }, () => true);
  expect(legacy.attempts).toEqual([sources.url]);
});

test("retries MP3 once when AAC fails unless playback was superseded", async () => {
  const audio = player(true, true);
  await playDisc(audio, sources, () => true);
  expect(audio.attempts).toEqual([sources.aacUrl, sources.url]);
  const stopped = player(true, true);
  await playDisc(stopped, sources, () => false);
  expect(stopped.attempts).toEqual([sources.aacUrl]);
});
