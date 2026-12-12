import { describe, expect, spyOn, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryRewardCapStore } from "@xom/adapters";
import { DAY_MS, rewardIdempotencyKey } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  type ApplyCappedRewardInput,
  applyCappedReward,
  DAILY_CAP_TTL_SECONDS,
  dailyCapKey,
  weeklyCapKey,
} from "#src/economy/reward-engine.ts";
import { readReward } from "#src/economy/rewards.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_reward_recovery");
const atMs = Date.parse("2026-12-10T10:00:00Z");
const date = new Date(atMs);
const timeZone = "Asia/Ho_Chi_Minh";

async function setupReward() {
  const userId = await makeUser(deps.db, "rewardrecovery");
  await deps.db
    .update(schema.users)
    .set({ createdAt: new Date(atMs - 10 * DAY_MS) })
    .where(eq(schema.users.id, userId));
  const clock = new FakeClock(date);
  const capStore = new MemoryRewardCapStore(clock);
  const eventBus = new MemoryEventBus();
  return { userId, capStore, eventBus, clock, engineDeps: { ...deps, clock, capStore, eventBus } };
}

function gatheringReward(userId: string, spaceId: string | null = null): ApplyCappedRewardInput {
  return {
    userId,
    spaceId,
    reason: "gathering",
    amount: 15,
    idempotencyKey: rewardIdempotencyKey("gathering", Bun.randomUUIDv7(), userId),
    sourceBusEventId: Bun.randomUUIDv7(),
    atMs,
  };
}

describe("reward recovery", () => {
  test("late distinct rewards share the daily Xu cap after the primary counter expires", async () => {
    const { userId, capStore, clock, engineDeps } = await setupReward();
    const coinsKey = dailyCapKey(userId, atMs, timeZone, "coins");
    await capStore.add(coinsKey, 149, DAILY_CAP_TTL_SECONDS);
    const inputs = [gatheringReward(userId), gatheringReward(userId)];
    const results = await Promise.all(inputs.map((input) => applyCappedReward(engineDeps, input)));
    expect(results.map((result) => result.cappedCoins).sort()).toEqual([0, 1]);
    expect(await capStore.get(coinsKey)).toBe(150);
    expect(await capStore.get(dailyCapKey(userId, atMs, timeZone, "gathering"))).toBe(1);
    clock.advance(3 * DAY_MS);
    expect(await capStore.get(coinsKey)).toBe(0);
    const late = gatheringReward(userId);
    expect(await applyCappedReward(engineDeps, late)).toEqual({
      userCoins: 0,
      fundCoins: 0,
      xp: 0,
      cappedCoins: 0,
      replayed: false,
    });
    expect(await capStore.get(coinsKey)).toBe(0);
    expect(await readReward(deps.db, late.idempotencyKey)).toBeNull();
  });

  test("late distinct rewards cannot reuse a daily count allowance after the primary expires", async () => {
    const { userId, capStore, clock, engineDeps } = await setupReward();
    for (let i = 0; i < 3; i++) {
      const result = await applyCappedReward(engineDeps, gatheringReward(userId));
      expect(result.cappedCoins).toBe(15);
    }

    clock.advance(3 * DAY_MS);
    const countKey = dailyCapKey(userId, atMs, timeZone, "gathering");
    expect(await capStore.get(countKey)).toBe(0);
    const late = gatheringReward(userId);
    expect(await applyCappedReward(engineDeps, late)).toMatchObject({ cappedCoins: 0, replayed: false });
    expect(await readReward(deps.db, late.idempotencyKey)).toBeNull();
  });

  test("an examined zero reward stays zero after Redis loss and receipt expiry", async () => {
    const { userId, capStore, clock, engineDeps } = await setupReward();
    const coinsKey = dailyCapKey(userId, atMs, timeZone, "coins");
    await capStore.add(coinsKey, 150, DAILY_CAP_TTL_SECONDS);
    const clipped = gatheringReward(userId);
    expect(await applyCappedReward(engineDeps, clipped)).toMatchObject({ cappedCoins: 0, replayed: false });

    clock.advance(9 * DAY_MS);
    const emptyCapStore = new MemoryRewardCapStore(clock);
    const reserve = spyOn(emptyCapStore, "reserve");
    expect(await applyCappedReward({ ...engineDeps, capStore: emptyCapStore }, clipped)).toEqual({
      userCoins: 0,
      fundCoins: 0,
      xp: 0,
      cappedCoins: 0,
      replayed: true,
    });
    expect(reserve).not.toHaveBeenCalled();
    expect(await readReward(deps.db, clipped.idempotencyKey)).toBeNull();
  });

  test("a rolled-back ledger write retries the original clipped reward without charging the caps again", async () => {
    const { userId, capStore, engineDeps } = await setupReward();
    const input = gatheringReward(userId);
    const coinsKey = dailyCapKey(userId, atMs, timeZone, "coins");
    const countKey = dailyCapKey(userId, atMs, timeZone, "gathering");
    await capStore.add(coinsKey, 148, DAILY_CAP_TTL_SECONDS);

    const runTransaction = deps.db.transaction.bind(deps.db);
    const interrupted = spyOn(deps.db, "transaction").mockImplementationOnce((write) =>
      runTransaction(async (tx) => {
        await write(tx);
        throw new Error("ledger transaction interrupted");
      }),
    );
    try {
      await expect(applyCappedReward(engineDeps, input)).rejects.toThrow("ledger transaction interrupted");
    } finally {
      interrupted.mockRestore();
    }

    expect(await readReward(deps.db, input.idempotencyKey)).toBeNull();
    expect(await applyCappedReward(engineDeps, input)).toEqual({
      userCoins: 2,
      fundCoins: 0,
      xp: 2,
      cappedCoins: 2,
      replayed: false,
    });
    expect(await capStore.get(coinsKey)).toBe(150);
    expect(await capStore.get(countKey)).toBe(1);
  });

  test("redelivery after a ledger commit resumes publication without duplicate bus events or cap charges", async () => {
    const { userId, eventBus, clock, engineDeps } = await setupReward();
    const input = gatheringReward(userId, await makeSpace(deps.db, userId));
    const published: BusEvent[] = [];
    const delivered = Promise.withResolvers<void>();
    const sub = await eventBus.subscribe({ group: "recovery", consumer: "observer" }, async (busEvent) => {
      published.push(busEvent);
      if (published.length === 4) delivered.resolve();
    });
    try {
      const append = eventBus.publish.bind(eventBus);
      const attempted: BusEvent[] = [];
      const failAfterAppend = spyOn(eventBus, "publish").mockImplementation(async (busEvent, options) => {
        attempted.push(busEvent);
        await append(busEvent, options);
        if (attempted.length === 2) throw new Error("bus response lost");
      });
      try {
        await expect(applyCappedReward(engineDeps, input)).rejects.toThrow("bus response lost");
        expect(await readReward(deps.db, input.idempotencyKey)).toMatchObject({
          result: { userCoins: 12, fundCoins: 3, xp: 15 },
        });

        clock.advance(DAY_MS);
        const emptyCapStore = new MemoryRewardCapStore(clock);
        const replayed = await applyCappedReward({ ...engineDeps, capStore: emptyCapStore }, input);
        expect(replayed).toEqual({ userCoins: 12, fundCoins: 3, xp: 15, cappedCoins: 15, replayed: true });
        expect(await emptyCapStore.get(dailyCapKey(userId, atMs, timeZone, "coins"))).toBe(0);
        expect(await emptyCapStore.get(dailyCapKey(userId, atMs, timeZone, "gathering"))).toBe(0);
      } finally {
        failAfterAppend.mockRestore();
      }

      await delivered.promise;
      expect(attempted.slice(0, 2)).toEqual(attempted.slice(2, 4));
      expect(published.filter((busEvent) => busEvent.type === "reward.granted")).toHaveLength(1);
      expect(published.filter((busEvent) => busEvent.type === "wallet.changed")).toHaveLength(3);
      expect(new Set(published.map((busEvent) => busEvent.busEventId)).size).toBe(4);
    } finally {
      await sub.stop();
    }
  });

  test("weekly keys use the personal ISO week across the year boundary", () => {
    const sunday = Date.parse("2027-01-03T16:59:59.999Z");
    const monday = Date.parse("2027-01-03T17:00:00.000Z");
    expect(weeklyCapKey("user", sunday, timeZone, "file_shared")).toBe("cap:user:202653:file_shared");
    expect(weeklyCapKey("user", monday, timeZone, "file_shared")).toBe("cap:user:202701:file_shared");
  });
});
