import { describe, expect, test } from "bun:test";
import { FakeClock, FakeMediaProvider } from "@xom/adapters";
import { createMediaRemovals } from "#src/media-removals.ts";

describe("media removals", () => {
  test("a grant waits until the second of the revoke cutoff has started", async () => {
    const clock = new FakeClock(new Date("2026-12-07T03:00:00.250Z"));
    const waits: number[] = [];
    const timer = Promise.withResolvers<void>();
    const removals = createMediaRemovals({
      media: new FakeMediaProvider(),
      log: { info() {}, warn() {}, error() {} },
      clock,
      sleep: (ms) => {
        waits.push(ms);
        return timer.promise;
      },
    });
    removals.remove({ mediaRoom: "zone-z", userId: "u-1", lostAccessAtMs: clock.now().getTime() });
    let settled = false;
    const done = removals.settle("u-1", "zone-z").then(() => {
      settled = true;
    });
    await Bun.sleep(5);
    expect(waits).toEqual([750]);
    expect(settled).toBe(false);
    clock.advance(750);
    timer.resolve();
    await done;
    expect(settled).toBe(true);
  });
});
