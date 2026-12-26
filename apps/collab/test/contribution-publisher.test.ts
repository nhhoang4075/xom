import { describe, expect, test } from "bun:test";
import { startCollabContributionPublisher } from "#src/contribution-publisher.ts";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("collab contribution publisher", () => {
  test("does not poll publish or cleanup tasks while idle", async () => {
    let publishes = 0;
    let cleanups = 0;
    let expiryReads = 0;
    const publisher = startCollabContributionPublisher(
      { db: {} as never, clock: { now: () => new Date() }, eventBus: {} as never },
      {
        async publishPending() {
          publishes++;
        },
        async deleteExpired() {
          cleanups++;
          return 0;
        },
        async nextExpiry() {
          expiryReads++;
          return null;
        },
      },
    );

    await wait(20);
    expect([publishes, cleanups]).toEqual([1, 1]);
    expect(expiryReads).toBeGreaterThan(0);

    publisher.notify();
    await wait(20);
    expect([publishes, cleanups]).toEqual([2, 1]);
    await publisher.stop();
  });

  test("does not busy-loop when the next expiry is further away than a timer can wait", async () => {
    const now = Date.now();
    let cleanups = 0;
    const publisher = startCollabContributionPublisher(
      { db: {} as never, clock: { now: () => new Date() }, eventBus: {} as never },
      {
        async publishPending() {},
        async deleteExpired() {
          cleanups++;
          return 0;
        },
        async nextExpiry() {
          return new Date(now + 30 * 24 * 60 * 60 * 1000);
        },
        now: () => now,
      },
    );

    await wait(100);
    expect(cleanups).toBe(1);
    await publisher.stop();
  });
});
