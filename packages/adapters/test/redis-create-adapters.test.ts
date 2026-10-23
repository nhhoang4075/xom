import { describe, expect, test } from "bun:test";
import { BullMqJobQueue, createAdapters, RedisEventBus, RedisRateLimiter } from "#src/index.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

// The factory with all three Redis adapters. It never publishes or enqueues: those would use the real `bus:activity` stream
// and the default BullMQ prefix on the shared Redis. Needs TEST_REDIS_URL.
if (TEST_REDIS_URL) {
  const { namespace } = useTestRedis((ns) => [`ratelimit:${ns}:*`]);

  describe("createAdapters with Redis", () => {
    const env = {
      APP_ENV: "production",
      MAILER: "console",
      IDENTITY: "fake",
      OBJECT_STORE: "disk",
      RATE_LIMITER: "redis",
      EVENT_BUS: "redis",
      JOB_QUEUE: "bullmq",
      REDIS_URL: TEST_REDIS_URL,
    };

    test("builds RedisRateLimiter, RedisEventBus and BullMqJobQueue on ONE client, and close() shuts it down", async () => {
      const adapters = createAdapters({
        ...env,
        APP_ENV: "dev",
        OBJECT_STORE_SECRET: "s".repeat(32),
      });
      expect(adapters.rateLimiter).toBeInstanceOf(RedisRateLimiter);
      expect(adapters.eventBus).toBeInstanceOf(RedisEventBus);
      expect(adapters.jobQueue).toBeInstanceOf(BullMqJobQueue);
      const key = `${namespace}:user:1`;
      const first = await adapters.rateLimiter.consume({
        key,
        policyName: "user",
        limit: 2,
        windowSeconds: 60,
      });
      expect(first.remaining).toBe(1);
      await adapters.close();
      await adapters.close(); // safe to call twice
      await expect(
        adapters.rateLimiter.consume({ key, policyName: "user", limit: 2, windowSeconds: 60 }),
      ).rejects.toThrow("closed");
    });
  });
}
