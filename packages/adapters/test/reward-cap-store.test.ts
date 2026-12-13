import { describe, expect, test } from "bun:test";
import type { RewardCapStore } from "@xom/core/ports/reward-cap-store";
import { applyDailyCap, withinCountLimit } from "@xom/core/rules";
import { createRewardCapStore, FakeClock, MemoryRewardCapStore, RedisRewardCapStore } from "#src/index.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

async function expectAtomicReservation(
  store: RewardCapStore & { get(key: string): Promise<number> },
  userId: string,
) {
  const count = { key: `cap:${userId}:20261210:gathering`, ttlSeconds: 48 * 3600 };
  const coins = { key: `cap:${userId}:20261210:coins`, ttlSeconds: 48 * 3600 };
  const reserve = (id: number) =>
    store.reserve(
      { count, coins, receipt: { key: `cap:gathering:${id}:${userId}:receipt`, ttlSeconds: 8 * 24 * 3600 } },
      (usedCount, earnedToday) =>
        withinCountLimit("gathering", usedCount)
          ? applyDailyCap({ amount: 15, reason: "gathering", earnedToday })
          : 0,
    );

  const first = await Promise.all([reserve(1), reserve(2), reserve(3), reserve(4), reserve(4)]);
  expect(first.filter((result) => result?.coins === 15 && !result.replayed)).toHaveLength(3);
  expect(first.filter((result) => result?.coins === 0 && !result.replayed)).toHaveLength(1);
  expect(first.filter((result) => result?.replayed)).toHaveLength(1);
  expect(await store.get(count.key)).toBe(3);
  expect(await store.get(coins.key)).toBe(45);
  for (let id = 1; id <= 4; id++) {
    expect(await reserve(id)).toEqual({ coins: first[id - 1]!.coins, replayed: true });
  }
}

function reserveWithRetainedCounters(store: RewardCapStore) {
  const daily = (reason: string) => {
    const key = `cap:retained:20261210:${reason}`;
    return { key, ttlSeconds: 48 * 3600, retained: { key: `${key}:retained`, ttlSeconds: 8 * 24 * 3600 } };
  };
  const count = daily("thanks");
  const coins = daily("coins");
  return {
    count,
    coins,
    reserve: (reasonId: number) =>
      store.reserve(
        {
          count,
          coins,
          receipt: { key: `cap:thanks:${reasonId}:retained:receipt`, ttlSeconds: 8 * 24 * 3600 },
        },
        (used, earnedToday) =>
          withinCountLimit("thanks", used) ? applyDailyCap({ amount: 3, reason: "thanks", earnedToday }) : 0,
      ),
  };
}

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

  test("memory reserves the count and daily Xu once for each reward", async () => {
    await expectAtomicReservation(new MemoryRewardCapStore(), "memory");
  });

  test("memory rejects a reservation at its deadline even if a receipt exists", async () => {
    const clock = new FakeClock(new Date("2026-12-10T00:00:00Z"));
    const store = new MemoryRewardCapStore(clock);
    const receipt = { key: "cap:gathering:existing:receipt", ttlSeconds: 480 };
    const coins = { key: "cap:memory:20261210:coins", ttlSeconds: 480 };
    const reservation = { receipt, coins, expiresAtMs: clock.now().getTime() + 1 };

    const zeroReceipt = { ...receipt, key: "cap:gathering:zero:receipt" };
    const missingReceipt = { ...receipt, key: "cap:gathering:missing:receipt" };
    expect(await store.reserve(reservation, () => 15)).toEqual({ coins: 15, replayed: false });
    expect(await store.reserve({ ...reservation, receipt: zeroReceipt }, () => 0)).toEqual({
      coins: 0,
      replayed: false,
    });
    clock.advance(1);
    expect(await store.reserve(reservation, () => 30)).toBeNull();
    expect(await store.readReceipt(receipt.key)).toBe(15);
    expect(await store.readReceipt(zeroReceipt.key)).toBe(0);
    expect(await store.readReceipt(missingReceipt.key)).toBeNull();
    expect(await store.get(coins.key)).toBe(15);
  });

  test("memory retains daily totals without recreating expired daily keys", async () => {
    const clock = new FakeClock(new Date("2026-12-10T00:00:00Z"));
    const store = new MemoryRewardCapStore(clock);
    const { count, coins, reserve } = reserveWithRetainedCounters(store);
    await store.add(coins.key, 146, coins.ttlSeconds);
    expect(await reserve(1)).toEqual({ coins: 3, replayed: false });
    clock.advance(3 * 24 * 3_600_000);
    expect(await reserve(2)).toEqual({ coins: 1, replayed: false });
    expect(await store.get(count.key)).toBe(0);
    expect(await store.get(coins.key)).toBe(0);
    expect(await store.get(count.retained.key)).toBe(2);
    expect(await store.get(coins.retained.key)).toBe(150);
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

    test("reserves the count and daily Xu once for each reward under contention", async () => {
      const store = new RedisRewardCapStore(ctx.redis, false, ctx.namespace);
      await expectAtomicReservation(store, "atomic");
    });

    test("Redis uses its clock to reject an expired reward without changing receipts or counters", async () => {
      const store = new RedisRewardCapStore(ctx.redis, false, ctx.namespace);
      const [seconds, microseconds] = await ctx.redis.client.time();
      const now = Number(seconds) * 1000 + Math.floor(Number(microseconds) / 1000);
      const receipt = { key: "cap:gathering:existing:receipt", ttlSeconds: 480 };
      const coins = { key: "cap:redis:20261210:coins", ttlSeconds: 480 };
      const reservation = { receipt, coins, expiresAtMs: now + 60_000 };
      expect(await store.reserve(reservation, () => 15)).toEqual({ coins: 15, replayed: false });
      expect(await store.reserve(reservation, () => 30)).toEqual({ coins: 15, replayed: true });
      const zeroReceipt = { ...receipt, key: "cap:gathering:zero:receipt" };
      expect(await store.reserve({ ...reservation, receipt: zeroReceipt }, () => 0)).toEqual({
        coins: 0,
        replayed: false,
      });
      expect(await store.reserve({ ...reservation, expiresAtMs: now }, () => 30)).toBeNull();

      const expiredReceipt = { ...receipt, key: "cap:gathering:expired:receipt" };
      expect(
        await store.reserve({ ...reservation, receipt: expiredReceipt, expiresAtMs: now }, () => 30),
      ).toBeNull();
      expect(await store.readReceipt(receipt.key)).toBe(15);
      expect(await store.readReceipt(zeroReceipt.key)).toBe(0);
      expect(await store.readReceipt(expiredReceipt.key)).toBeNull();
      expect(await ctx.redis.client.exists(`${ctx.namespace}:${expiredReceipt.key}`)).toBe(0);
      expect(await store.get(coins.key)).toBe(15);
    });

    test("Redis retains daily totals while the primary keys keep their 48 hour expiry", async () => {
      const store = new RedisRewardCapStore(ctx.redis, false, ctx.namespace);
      const { count, coins, reserve } = reserveWithRetainedCounters(store);
      await store.add(coins.key, 146, coins.ttlSeconds);
      expect(await reserve(1)).toEqual({ coins: 3, replayed: false });
      const fullKey = (key: string) => `${ctx.namespace}:${key}`;
      expect(await ctx.redis.client.ttl(fullKey(coins.key))).toBeLessThanOrEqual(48 * 3600);
      expect(await ctx.redis.client.ttl(fullKey(coins.retained.key))).toBeGreaterThan(7 * 24 * 3600);

      await ctx.redis.client.del(fullKey(count.key), fullKey(coins.key));
      expect(await reserve(2)).toEqual({ coins: 1, replayed: false });
      expect(await store.get(count.key)).toBe(0);
      expect(await store.get(coins.key)).toBe(0);
      expect(await store.get(count.retained.key)).toBe(2);
      expect(await store.get(coins.retained.key)).toBe(150);
    });
  });
});
