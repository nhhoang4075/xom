import { describe, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryRewardCapStore } from "@xom/adapters";
import { DAILY_COIN_CAP, DAILY_COIN_CAP_NEW_ACCOUNT, MINUTE_MS } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq } from "drizzle-orm";
import {
  applyCappedReward,
  closeEndedGatherings,
  findUnbalancedWallets,
  rewardCollabContribution,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_reward_engine");
const s = schema;

describe("reward engine (F-ECO-02, F-GAM-02)", () => {
  test("applyCappedReward enforces per-reason count limits, shared daily caps, new accounts and emits BusEvents", async () => {
    const t0 = Date.parse("2026-12-10T10:00:00Z");
    const clock = new FakeClock(new Date(t0));
    const bus = new MemoryEventBus();
    const capStore = new MemoryRewardCapStore(clock);
    const published: BusEvent[] = [];
    const sub = await bus.subscribe({ group: "test", consumer: "c1" }, async (e) => {
      published.push(e);
    });

    const userId = await makeUser(deps.db, "capuser");
    const spaceId = await makeSpace(deps.db, userId);
    await deps.db
      .update(s.users)
      .set({ createdAt: new Date(t0 - 10 * 24 * 3600_000) })
      .where(eq(s.users.id, userId));

    const engineDeps = { ...deps, clock, eventBus: bus, capStore };

    for (let i = 1; i <= 3; i++) {
      const r = await applyCappedReward(engineDeps, {
        userId,
        spaceId,
        reason: "gathering",
        amount: 15,
        idempotencyKey: `gathering:g${i}:${userId}`,
        sourceBusEventId: Bun.randomUUIDv7(),
        atMs: t0 + i * 1000,
      });
      expect(r).toEqual({ userCoins: 12, fundCoins: 3, xp: 15, cappedCoins: 15, replayed: false });
    }

    const fourth = await applyCappedReward(engineDeps, {
      userId,
      spaceId,
      reason: "gathering",
      amount: 15,
      idempotencyKey: `gathering:g4:${userId}`,
      sourceBusEventId: Bun.randomUUIDv7(),
      atMs: t0 + 4000,
    });
    expect(fourth.cappedCoins).toBe(0);

    const replay = await applyCappedReward(engineDeps, {
      userId,
      spaceId,
      reason: "gathering",
      amount: 15,
      idempotencyKey: `gathering:g1:${userId}`,
      sourceBusEventId: Bun.randomUUIDv7(),
      atMs: t0 + 5000,
    });
    expect(replay.cappedCoins).toBe(0);

    await capStore.add(`cap:${userId}:20261210:coins`, DAILY_COIN_CAP - 45 - 2, 172_800);
    const trimmed = await applyCappedReward(engineDeps, {
      userId,
      spaceId,
      reason: "collab_contribution",
      amount: 5,
      idempotencyKey: `collab_contribution:g1:${userId}`,
      sourceBusEventId: Bun.randomUUIDv7(),
      atMs: t0 + 6000,
    });
    expect(trimmed).toEqual({ userCoins: 2, fundCoins: 0, xp: 2, cappedCoins: 2, replayed: false });

    const newUser = await makeUser(deps.db, "newuser");
    await deps.db
      .update(s.users)
      .set({ createdAt: new Date(t0 - 3600_000) })
      .where(eq(s.users.id, newUser));
    const newRes = await applyCappedReward(engineDeps, {
      userId: newUser,
      spaceId: null,
      reason: "focus",
      amount: 100,
      idempotencyKey: `focus:f1:${newUser}`,
      sourceBusEventId: Bun.randomUUIDv7(),
      atMs: t0,
    });
    expect(newRes.cappedCoins).toBe(DAILY_COIN_CAP_NEW_ACCOUNT);

    await new Promise((r) => setTimeout(r, 20));
    await sub.stop();
    expect(published.filter((e) => e.type === "reward.granted").length).toBe(5);
    expect(published.filter((e) => e.type === "wallet.changed").length).toBeGreaterThanOrEqual(11);
    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });

  test("closeEndedGatherings closes gatherings past dip tolerance, excludes guests, and rewards collab_contribution once per gathering", async () => {
    const t0 = Date.parse("2026-12-10T08:00:00Z");
    const clock = new FakeClock(new Date(t0 + 40 * MINUTE_MS));
    const bus = new MemoryEventBus();
    const capStore = new MemoryRewardCapStore(clock);

    const a = await makeUser(deps.db, "gatha");
    const b = await makeUser(deps.db, "gathb");
    const c = await makeUser(deps.db, "gathc");
    const guest = await makeUser(deps.db, "gathguest");
    const spaceId = await makeSpace(deps.db, a);
    await deps.db.insert(s.spaceMembers).values([
      { spaceId, userId: b, role: "member" },
      { spaceId, userId: c, role: "member" },
      { spaceId, userId: guest, role: "guest" },
    ]);
    for (const u of [a, b, c, guest]) {
      await deps.db
        .update(s.users)
        .set({ createdAt: new Date(t0 - 10 * 24 * 3600_000) })
        .where(eq(s.users.id, u));
    }

    const [zone] = await deps.db
      .insert(s.zones)
      .values({ spaceId, zoneKey: "gath-room", name: "Phòng tụ họp", mode: "talk", privacy: "open" })
      .returning();
    const zoneId = zone!.id;

    const visitEnd = new Date(t0 + 35 * MINUTE_MS);
    await deps.db.insert(s.zoneVisits).values(
      [a, b, c, guest].map((userId) => ({
        spaceId,
        zoneId,
        userId,
        enteredAt: new Date(t0),
        lastSeenAt: visitEnd,
        leftAt: visitEnd,
      })),
    );

    const engineDeps = { ...deps, clock, eventBus: bus, capStore };
    const early = await closeEndedGatherings(engineDeps, {
      spaceId,
      zoneId,
      sourceBusEventId: Bun.randomUUIDv7(),
      nowMs: t0 + 36 * MINUTE_MS,
    });
    expect(early.closed).toHaveLength(0);
    expect(early.hasOngoing).toBe(true);

    const closed = await closeEndedGatherings(engineDeps, {
      spaceId,
      zoneId,
      sourceBusEventId: Bun.randomUUIDv7(),
      nowMs: t0 + 40 * MINUTE_MS,
    });
    expect(closed.closed).toHaveLength(1);
    expect(closed.closed[0]?.rewardedUserIds.sort()).toEqual([a, b, c].sort());

    const again = await closeEndedGatherings(engineDeps, {
      spaceId,
      zoneId,
      sourceBusEventId: Bun.randomUUIDv7(),
      nowMs: t0 + 45 * MINUTE_MS,
    });
    expect(again.closed).toHaveLength(0);

    const collab1 = await rewardCollabContribution(engineDeps, {
      spaceId,
      zoneId,
      userId: a,
      atMs: t0 + 10 * MINUTE_MS,
      sourceBusEventId: Bun.randomUUIDv7(),
    });
    expect(collab1).toEqual({ userCoins: 4, fundCoins: 1, xp: 5, cappedCoins: 5, replayed: false });

    const collabDup = await rewardCollabContribution(engineDeps, {
      spaceId,
      zoneId,
      userId: a,
      atMs: t0 + 20 * MINUTE_MS,
      sourceBusEventId: Bun.randomUUIDv7(),
    });
    expect(collabDup?.replayed).toBe(true);

    const outside = await rewardCollabContribution(engineDeps, {
      spaceId,
      zoneId,
      userId: a,
      atMs: t0 + 50 * MINUTE_MS,
      sourceBusEventId: Bun.randomUUIDv7(),
    });
    expect(outside).toBeNull();

    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });
});
