import { describe, expect, test } from "bun:test";
import {
  canPublishInZone,
  isCameraBackgroundTooSlow,
  MEDIA_TOKEN_TTL_SECONDS,
  mediaRevokeCutoffMs,
} from "#src/rules/media.ts";

describe("media rules", () => {
  test("a MediaToken lives 10 minutes", () => {
    expect(MEDIA_TOKEN_TTL_SECONDS).toBe(600);
  });

  test("the revoke cutoff is the second after the removal call", () => {
    expect(mediaRevokeCutoffMs(100_000)).toBe(101_000);
    expect(mediaRevokeCutoffMs(100_999)).toBe(101_000);
  });

  test("the camera background is too slow below 24 FPS over five seconds (F-MED-04)", () => {
    expect(isCameraBackgroundTooSlow(120, 5_000)).toBe(false);
    expect(isCameraBackgroundTooSlow(119, 5_000)).toBe(true);
    expect(isCameraBackgroundTooSlow(115, 5_000)).toBe(true);
    expect(isCameraBackgroundTooSlow(0, 5_000)).toBe(true);
    expect(isCameraBackgroundTooSlow(10, 4_999)).toBe(false);
  });

  test("canPublish: talk allows, quiet never, stage only for the person on the stage", () => {
    expect(canPublishInZone("talk", false)).toBe(true);
    expect(canPublishInZone("quiet", false)).toBe(false);
    expect(canPublishInZone("quiet", true)).toBe(false);
    expect(canPublishInZone("stage", false)).toBe(false);
    expect(canPublishInZone("stage", true)).toBe(true);
  });
});
