import { describe, expect, test } from "bun:test";
import { FakeClock, MemoryPresenceStore } from "@xom/adapters";
import { Conn } from "#src/connection.ts";
import {
  createPresenceWriter,
  PRESENCE_REFRESH_INTERVAL_MS,
  startPresenceRefresh,
} from "#src/presence-writer.ts";
import type { SpaceRuntime } from "#src/space-registry.ts";

const logger = { info() {}, warn() {}, error() {} };

describe("world presence writer", () => {
  test("writes online on join, changes state, refreshes, and removes the field", async () => {
    const clock = new FakeClock(new Date("2026-12-12T00:00:00.000Z"));
    const store = new MemoryPresenceStore(clock);
    const conn = new Conn("user-1", "space-1", "member", clock.now().getTime());
    conn.state = "joined";
    const runtime = {
      conns: new Map([[conn.userId, conn]]),
      sim: { avatarOf: () => undefined },
    } as unknown as SpaceRuntime;
    conn.runtime = runtime;
    const writer = createPresenceWriter({ store, log: logger, now: () => clock.now().getTime() });

    await writer.connected(conn, clock.now().getTime());
    expect(await store.get(conn.spaceId, conn.userId)).toEqual({
      state: "online",
      connectedAt: clock.now().getTime(),
    });

    clock.advance(30_000);
    await writer.set(conn, "busy");
    expect(await store.get(conn.spaceId, conn.userId)).toEqual({
      state: "busy",
      connectedAt: clock.now().getTime() - 30_000,
    });

    clock.advance(PRESENCE_REFRESH_INTERVAL_MS);
    await writer.refresh([conn]);
    clock.advance(89_999);
    expect(await store.get(conn.spaceId, conn.userId)).toMatchObject({ state: "busy" });
    clock.advance(1);
    expect(await store.get(conn.spaceId, conn.userId)).toBeNull();

    await writer.remove(conn);
    expect(await store.get(conn.spaceId, conn.userId)).toBeNull();
  });

  test("schedules presence refresh every 30 seconds and cancels the timer", () => {
    let handler: (() => void) | undefined;
    let delay = 0;
    let cleared = false;
    let refreshes = 0;
    const setTimer = ((callback: TimerHandler, milliseconds?: number) => {
      handler = callback as () => void;
      delay = milliseconds ?? 0;
      return 1;
    }) as unknown as typeof setInterval;
    const clearTimer = (() => {
      cleared = true;
    }) as unknown as typeof clearInterval;

    const stop = startPresenceRefresh(async () => void refreshes++, setTimer, clearTimer);
    expect(delay).toBe(30_000);
    handler?.();
    expect(refreshes).toBe(1);
    stop();
    expect(cleared).toBe(true);
  });
});
