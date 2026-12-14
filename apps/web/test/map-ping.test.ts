import { describe, expect, test } from "bun:test";
import { MapPingBuffer, MapPingSelection, mapPingViewportPoint } from "#src/lib/world/map-ping.ts";

describe("map ping", () => {
  test("walks normally and only uses the first armed tap for a ping", () => {
    const mode = new MapPingSelection();
    const target = { x: 101.2, y: 205.9 };
    expect(mode.select(target, "room")).toEqual({ kind: "walk", point: target });
    expect(mode.toggle("room")).toBe(true);
    expect(mode.select(target, "room")).toEqual({ kind: "ping", point: { x: 101, y: 205 } });
    expect(mode.armed).toBe(false);
    expect(mode.select(target, "room")).toEqual({ kind: "walk", point: target });
  });

  test("cancellation returns to walking and a stale room target cannot send or walk", () => {
    const mode = new MapPingSelection();
    const target = { x: 10, y: 20 };
    mode.toggle("room");
    mode.cancel();
    expect(mode.select(target, "room")).toEqual({ kind: "walk", point: target });
    mode.toggle("room");
    expect(mode.select(target, "other")).toEqual({ kind: "skip" });
    expect(mode.armed).toBe(false);
  });

  test("rejects invalid wire coordinates without falling back to walking", () => {
    const mode = new MapPingSelection();
    for (const x of [-0.1, 1_000_001, Infinity, Number.NaN]) {
      mode.toggle("room");
      expect(mode.select({ x, y: 20 }, "room")).toEqual({ kind: "skip" });
      expect(mode.armed).toBe(false);
    }
  });

  test("only displays authoritative unexpired pings for the current room", () => {
    const pings = new MapPingBuffer();
    const ping = { x: 8, y: 9, t: 1000, expiresAt: 4000, zoneId: "room" };
    pings.show(ping, null, 1000);
    pings.show(ping, "other", 1000);
    expect(pings.visible("room", 1000)).toEqual([]);
    pings.show(ping, "room", 1000);
    pings.show(ping, "room", 1001);
    expect(pings.visible("room", 3999)).toEqual([ping]);
    expect(pings.visible("room", 4000)).toEqual([]);
    pings.show(ping, "room", 4001);
    expect(pings.visible("room", 4001)).toEqual([]);
  });

  test("does not revive markers after changing rooms or clearing the snapshot", () => {
    const pings = new MapPingBuffer();
    const ping = { x: 8, y: 9, t: 1000, expiresAt: 4000, zoneId: "room" };
    pings.show(ping, "room", 1000);
    expect(pings.visible("other", 1001)).toEqual([]);
    expect(pings.visible("room", 1002)).toEqual([]);
    pings.show(ping, "room", 1003);
    pings.clear();
    expect(pings.visible("room", 1004)).toEqual([]);
  });

  test("a lobby ping is armed, validated and shown only in the lobby", () => {
    const mode = new MapPingSelection();
    const target = { x: 40, y: 50 };
    expect(mode.toggle(null)).toBe(true);
    expect(mode.select(target, null)).toEqual({ kind: "ping", point: target });
    mode.toggle(null);
    expect(mode.select(target, "room")).toEqual({ kind: "skip" });
    const pings = new MapPingBuffer();
    const ping = { x: 8, y: 9, t: 1000, expiresAt: 4000, zoneId: null };
    pings.show(ping, "room", 1000);
    expect(pings.visible(null, 1000)).toEqual([]);
    pings.show(ping, null, 1000);
    expect(pings.visible(null, 1500)).toEqual([ping]);
    expect(pings.visible("room", 1500)).toEqual([]);
  });

  test("projects the location at each zoom and hides markers outside the camera", () => {
    const viewport = { width: 800, height: 600 };
    expect(mapPingViewportPoint({ x: 300, y: 250 }, { x: 100, y: 100, ...viewport }, viewport)).toEqual({
      x: 200,
      y: 150,
    });
    const zoom = { x: 100, y: 100, width: 400, height: 300 };
    expect(mapPingViewportPoint({ x: 300, y: 250 }, zoom, viewport)).toEqual({ x: 400, y: 300 });
    expect(mapPingViewportPoint({ x: 500, y: 250 }, zoom, viewport)).toBeNull();
  });
});
