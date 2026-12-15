import { describe, expect, test } from "bun:test";
import {
  canSendMediaRenew,
  isMediaIdle,
  keepMediaRoom,
  MEDIA_HIDDEN_IDLE_MS,
  MEDIA_IDLE_MS,
  MEDIA_LINGER_MS,
  MEDIA_RENEW_BEFORE_MS,
  nextInRange,
  planProximity,
  proximityVolume,
  shouldRenewMediaToken,
  spaceRoomLive,
  tileDistance,
  zoneHasCompany,
  zoneRoomLive,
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

describe("connect only when someone is there", () => {
  const peer = (distanceTiles: number, publishing = false) => ({ distanceTiles, publishing });
  test("the space room needs someone near: below 3 tiles to start, up to 3.6 to stay", () => {
    expect(spaceRoomLive([], true, false)).toBe(false);
    expect(spaceRoomLive([peer(2.99)], true, false)).toBe(true);
    expect(spaceRoomLive([peer(3, true), peer(8, true)], true, false)).toBe(false);
    expect(spaceRoomLive([peer(3.6)], true, true)).toBe(true);
    expect(spaceRoomLive([peer(3.61)], true, true)).toBe(false);
  });
  test("the space room also needs a microphone, camera or screen share on in that group", () => {
    expect(spaceRoomLive([peer(1)], false, false)).toBe(false);
    expect(spaceRoomLive([peer(1, true)], false, false)).toBe(true);
    expect(spaceRoomLive([peer(1)], true, false)).toBe(true);
    expect(spaceRoomLive([peer(1), peer(5, true)], false, false)).toBe(false);
    expect(spaceRoomLive([peer(3.5, true)], false, true)).toBe(true);
  });
  test("a zone has company with at least one other person, or a recording", () => {
    expect(zoneHasCompany(0, false)).toBe(false);
    expect(zoneHasCompany(1, false)).toBe(true);
    expect(zoneHasCompany(0, true)).toBe(true);
  });
  test("the zone room needs company and someone with a microphone, camera or screen share on", () => {
    const zone = (
      othersInZone: number,
      othersPublishing: number,
      recording: boolean,
      selfPublishing: boolean,
    ) => zoneRoomLive({ othersInZone, othersPublishing, recording, selfPublishing });
    expect(zone(2, 0, false, false)).toBe(false);
    expect(zone(2, 1, false, false)).toBe(true);
    expect(zone(1, 0, false, true)).toBe(true);
    expect(zone(0, 0, false, true)).toBe(false);
    expect(zone(0, 0, true, true)).toBe(true);
    expect(zone(0, 0, true, false)).toBe(false);
  });
  test("the room stays 30 seconds after the last moment someone was there", () => {
    expect(MEDIA_LINGER_MS).toBe(30_000);
    expect(keepMediaRoom(true, null, 0)).toBe(true);
    expect(keepMediaRoom(false, null, 0)).toBe(false);
    expect(keepMediaRoom(false, 1000, 30_999)).toBe(true);
    expect(keepMediaRoom(false, 1000, 31_000)).toBe(false);
  });
  test("idle after 10 minutes on a visible page and 2 minutes on a hidden one", () => {
    expect(MEDIA_IDLE_MS).toBe(600_000);
    expect(MEDIA_HIDDEN_IDLE_MS).toBe(120_000);
    expect(isMediaIdle({ sinceActivityMs: 599_999, pageVisible: true, exempt: false })).toBe(false);
    expect(isMediaIdle({ sinceActivityMs: 600_000, pageVisible: true, exempt: false })).toBe(true);
    expect(isMediaIdle({ sinceActivityMs: 119_999, pageVisible: false, exempt: false })).toBe(false);
    expect(isMediaIdle({ sinceActivityMs: 120_000, pageVisible: false, exempt: false })).toBe(true);
    expect(isMediaIdle({ sinceActivityMs: 3_600_000, pageVisible: false, exempt: true })).toBe(false);
  });
});
