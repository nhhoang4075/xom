import { expect, test } from "bun:test";
import { isPlayableUrl } from "#src/lib/recording/recording-source.ts";

const origin = "http://localhost:3000";
const now = Date.parse("2026-12-21T10:00:00.000Z");
const later = "2026-12-21T10:05:00.000Z";

test("playback accepts only unexpired https links or links on the app's own origins", () => {
  expect(isPlayableUrl("https://files.example.com/a.mp4", later, origin, now)).toBe(true);
  expect(isPlayableUrl("/demo/recording-sample.mp4", later, origin, now)).toBe(true);
  expect(isPlayableUrl("http://evil.example.com/a.mp4", later, origin, now)).toBe(false);
  expect(isPlayableUrl("https://files.example.com/a.mp4", "2026-12-21T09:59:00.000Z", origin, now)).toBe(
    false,
  );
});
