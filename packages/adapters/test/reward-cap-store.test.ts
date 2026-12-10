import { describe, expect, test } from "bun:test";
import { createRewardCapStore, FakeClock, MemoryRewardCapStore, RedisRewardCapStore } from "#src/index.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

describe("RewardCapStore", () => {
  test("MemoryRewardCapStore increments, expires after ttlSeconds and resets", async () => {
    const clock = new FakeClock(new Date("2026-12-10T00:00:00Z"));
    const store = new MemoryRewardCapStore(clock);
    const key = "cap:u1:20261210:gathering";

    expect(await store.get(key)).toBe(0);
    expect(await store.add(key, 1, 60)).toBe(1);
    expect(await store.add(key, 2, 60)).toBe(3);
    expect(await store.get(key)).toBe(3);

    clock.advance(59_000);
    expect(await store.get(key)).toBe(3);
    clock.advance(1_000);
    expect(await store.get(key)).toBe(0);
    expect(await store.add(key, 5, 60)).toBe(5);
  });

  test("createRewardCapStore uses memory in dev and fails closed in production", () => {
    expect(createRewardCapStore({ APP_ENV: "dev" })).toBeInstanceOf(MemoryRewardCapStore);
    expect(() => createRewardCapStore({ APP_ENV: "production" })).toThrow("REDIS_URL");
  });

  describe.if(Boolean(TEST_REDIS_URL))("RedisRewardCapStore", () => {
    const ctx = useTestRedis((ns) => [`${ns}:cap:*`]);

    test("increments atomically and sets TTL on first write", async () => {
      const store = new RedisRewardCapStore(ctx.redis, false, ctx.namespace);
      const key = "cap:u1:20261210:coins";
      expect(await store.get(key)).toBe(0);
      expect(await store.add(key, 15, 172_800)).toBe(15);
      expect(await store.add(key, 5, 172_800)).toBe(20);
      expect(await store.get(key)).toBe(20);
      const ttl = await ctx.redis.client.ttl(`${ctx.namespace}:${key}`);
      expect(ttl).toBeGreaterThan(172_700);
      expect(ttl).toBeLessThanOrEqual(172_800);
    });
  });
});
