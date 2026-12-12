import { describe, expect, test } from "bun:test";
import { FakeClock, FakeMediaProvider, LiveKitMediaProvider } from "@xom/adapters";
import type { MediaParticipantRemoval } from "@xom/core/ports/media";
import { createMediaRemovals } from "#src/media-removals.ts";

class FailingMediaProvider extends FakeMediaProvider {
  constructor(private failuresLeft: number) {
    super();
  }

  override async removeParticipant(removal: MediaParticipantRemoval): Promise<void> {
    await super.removeParticipant(removal);
    if (this.failuresLeft-- > 0) throw new Error("livekit unavailable");
  }
}

function setup(failures: number) {
  const clock = new FakeClock(new Date("2026-12-07T03:00:00.250Z"));
  const media = new FailingMediaProvider(failures);
  const errors: string[] = [];
  const cutoffWaits: number[] = [];
  const retryDelays: number[] = [];
  const timers: (() => void)[] = [];
  const removals = createMediaRemovals({
    media,
    log: { info() {}, warn() {}, error: (message: string) => void errors.push(message) },
    clock,
    random: () => 1,
    sleep: async (ms) => {
      cutoffWaits.push(ms);
      clock.advance(ms);
    },
    retrySleep: (ms) => {
      retryDelays.push(ms);
      return new Promise<void>((resolve) => timers.push(resolve));
    },
  });
  const fire = async () => {
    await Bun.sleep(1);
    timers.shift()?.();
    await Bun.sleep(1);
  };
  const remove = () => removals.remove({ mediaRoom: "zone-z", userId: "u-1" });
  return { clock, removals, media, errors, cutoffWaits, retryDelays, timers, fire, remove };
}

describe("media removals", () => {
  test("a grant waits until the second of the revoke cutoff has started", async () => {
    const t = setup(0);
    t.remove();
    await t.removals.hold("u-1", "zone-z");
    expect(t.cutoffWaits).toEqual([750]);
  });

  test("a failing removal is retried with capped exponential backoff until it succeeds", async () => {
    const t = setup(8);
    t.remove();
    for (let i = 0; i < 12; i++) await t.fire();
    expect(t.media.removed).toHaveLength(9);
    expect(t.retryDelays).toEqual([500, 1000, 2000, 4000, 8000, 16_000, 30_000]);
    expect(t.timers).toHaveLength(0);
    expect(t.errors).toHaveLength(4);
    expect(t.errors[0]).toContain("mediaRoom=zone-z");
    expect(t.errors[0]).toContain("participant=u-1");
  });

  test("a LiveKit not-found response finishes removal without retrying", async () => {
    const realFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (async () => {
      calls++;
      return new Response(JSON.stringify({ code: "not_found", msg: "server not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      });
    }) as unknown as typeof fetch;
    const retryDelays: number[] = [];
    const retryTimers: (() => void)[] = [];
    const errors: string[] = [];
    const clock = new FakeClock(new Date("2026-12-07T03:00:00.250Z"));
    const media = new LiveKitMediaProvider({
      url: "wss://livekit.test",
      apiKey: "test-key",
      apiSecret: "test-secret",
    });
    const removals = createMediaRemovals({
      media,
      log: { info() {}, warn() {}, error: (message: string) => void errors.push(message) },
      clock,
      random: () => 1,
      sleep: async () => {},
      retrySleep: (ms) => {
        retryDelays.push(ms);
        return new Promise<void>((resolve) => retryTimers.push(resolve));
      },
    });

    try {
      removals.remove({ mediaRoom: "zone-z", userId: "u-1" });
      await removals.idle();
      await Bun.sleep(1);
      expect(calls).toBe(2);
      expect(retryDelays).toEqual([]);
      expect(errors).toEqual([]);
    } finally {
      removals.stop();
      for (const resolve of retryTimers) resolve();
      globalThis.fetch = realFetch;
    }
  });

  test("every attempt takes its cutoff from the second it is made, so it stays near LiveKit's time", async () => {
    const t = setup(3);
    t.remove();
    await Bun.sleep(1);
    for (let i = 0; i < 2; i++) {
      t.clock.advance(70_000);
      await t.fire();
    }
    const first = Date.parse("2026-12-07T03:00:01.000Z");
    expect(t.media.removed.map((r) => r.revokeBeforeMs)).toEqual([
      first,
      first,
      first + 70_000,
      first + 140_000,
    ]);
    await t.removals.hold("u-1", "zone-z");
    expect(t.cutoffWaits).toEqual([750]);
  });

  test("a new grant is not blocked by the backoff and drops the pending removal", async () => {
    const t = setup(100);
    t.remove();
    await t.fire();
    const held = await t.removals.hold("u-1", "zone-z");
    const before = t.media.removed.length;
    held.granted();
    held.release();
    for (let i = 0; i < 3; i++) await t.fire();
    expect(t.media.removed).toHaveLength(before);
    expect(t.timers).toHaveLength(0);
  });

  test("retries pause while a grant is being signed and resume when it is not sent", async () => {
    const t = setup(100);
    t.remove();
    const held = await t.removals.hold("u-1", "zone-z");
    await t.fire();
    expect(t.media.removed).toHaveLength(2);
    held.release();
    await t.fire();
    expect(t.media.removed).toHaveLength(3);
    t.removals.stop();
    await t.fire();
    expect(t.media.removed).toHaveLength(3);
  });
});
