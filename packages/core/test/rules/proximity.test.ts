import { describe, expect, test } from "bun:test";
import {
  canSendMediaRenew,
  MEDIA_RENEW_BEFORE_MS,
  nextInRange,
  planProximity,
  proximityVolume,
  shouldRenewMediaToken,
  tileDistance,
} from "#src/rules/proximity.ts";

describe("proximity hysteresis (F-MED-01)", () => {
  test("turns on below 3 tiles", () => {
    expect(nextInRange(false, 2.99)).toBe(true);
    expect(nextInRange(false, 3)).toBe(false);
  });
  test("turns off above 3.6 tiles", () => {
    expect(nextInRange(true, 3.61)).toBe(false);
    expect(nextInRange(true, 3.6)).toBe(true);
  });
  test("between 3 and 3.6 keeps the previous state", () => {
    for (const d of [3, 3.3, 3.6]) {
      expect(nextInRange(true, d)).toBe(true);
      expect(nextInRange(false, d)).toBe(false);
    }
  });
});

describe("proximity volume", () => {
  test("full at distance 0 and never below 15% in range", () => {
    expect(proximityVolume(0)).toBe(1);
    expect(proximityVolume(3.6)).toBeCloseTo(0.15, 10);
    expect(proximityVolume(10)).toBeCloseTo(0.15, 10);
  });
  test("drops as distance grows", () => {
    expect(proximityVolume(1)).toBeGreaterThan(proximityVolume(2));
    expect(proximityVolume(2)).toBeGreaterThan(proximityVolume(3));
  });
});

describe("proximity plan", () => {
  test("receives at most 12 video streams, nearest first, the rest audio only", () => {
    const people = Array.from({ length: 15 }, (_, i) => ({
      userId: `u${String(i).padStart(2, "0")}`,
      distanceTiles: 0.5 + i * 0.1,
      wasInRange: false,
    }));
    const plan = planProximity([...people].reverse());
    const video = plan.filter((p) => p.video).map((p) => p.userId);
    expect(video.length).toBe(12);
    expect(video).not.toContain("u12");
    expect(video).not.toContain("u13");
    expect(video).not.toContain("u14");
    expect(plan.filter((p) => p.audio).length).toBe(15);
  });
  test("nothing outside the radius", () => {
    const plan = planProximity([{ userId: "far", distanceTiles: 4, wasInRange: false }]);
    expect(plan[0]).toMatchObject({ inRange: false, audio: false, video: false, volume: 0 });
  });
  test("a person at 3.3 tiles stays on only if already on", () => {
    const plan = planProximity([
      { userId: "a", distanceTiles: 3.3, wasInRange: true },
      { userId: "b", distanceTiles: 3.3, wasInRange: false },
    ]);
    expect(plan.find((p) => p.userId === "a")?.audio).toBe(true);
    expect(plan.find((p) => p.userId === "b")?.audio).toBe(false);
  });
});

describe("tile distance", () => {
  test("is measured in tiles", () => {
    expect(tileDistance({ x: 0, y: 0 }, { x: 96, y: 0 }, 32)).toBe(3);
    expect(tileDistance({ x: 0, y: 0 }, { x: 96, y: 128 }, 32)).toBe(5);
  });
});

describe("token renewal", () => {
  test("renews when 5 minutes or less remain", () => {
    expect(MEDIA_RENEW_BEFORE_MS).toBe(300_000);
    expect(shouldRenewMediaToken(1_000_000, 1_000_000 - 300_001)).toBe(false);
    expect(shouldRenewMediaToken(1_000_000, 1_000_000 - 300_000)).toBe(true);
  });
  test("media:renew at most once per 10 seconds", () => {
    expect(canSendMediaRenew(null, 5)).toBe(true);
    expect(canSendMediaRenew(1000, 10_999)).toBe(false);
    expect(canSendMediaRenew(1000, 11_000)).toBe(true);
  });
});
