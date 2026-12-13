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
  gatheringCheckDueAt,
  recordGatheringCheck,
  runGatheringCheck,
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
    expect(replay.cappedCoins).toBe(15);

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

  test("gathering closure resumes every member after a partial failure", async () => {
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
    const input = { spaceId, zoneId, sourceAtMs: visitEnd.getTime() };
    const early = await closeEndedGatherings(engineDeps, { ...input, nowMs: t0 + 37 * MINUTE_MS });
    expect(early).toEqual({ closed: [], hasOngoing: true });

    let failed = false;
    const failingBus = {
      subscribe: bus.subscribe.bind(bus),
      publish: async (event: BusEvent, options?: { deduplicate?: boolean }) => {
        if (!failed && event.type === "wallet.changed") {
          failed = true;
          throw new Error("Redis unavailable");
        }
        await bus.publish(event, options);
      },
    };
    await expect(closeEndedGatherings({ ...engineDeps, eventBus: failingBus }, input)).rejects.toThrow(
      "Redis unavailable",
    );
    const persisted = await deps.db.select().from(s.gatherings).where(eq(s.gatherings.zoneId, zoneId));
    expect(persisted).toHaveLength(1);

    const payouts = await Promise.all([
      closeEndedGatherings(engineDeps, input),
      closeEndedGatherings(engineDeps, input),
    ]);
    expect(payouts.flatMap(({ closed }) => closed).every((g) => g.gatheringId === persisted[0]?.id)).toBe(
      true,
    );
    expect(await deps.db.select().from(s.gatherings).where(eq(s.gatherings.zoneId, zoneId))).toHaveLength(1);
    for (const userId of [a, b, c]) {
      const wallets = await deps.db.select().from(s.wallets).where(eq(s.wallets.userId, userId));
      expect(wallets.find((w) => w.currency === "coin")?.balance).toBe(12);
      expect(wallets.find((w) => w.currency === "xp")?.balance).toBe(15);
    }
    expect(await deps.db.select().from(s.wallets).where(eq(s.wallets.userId, guest))).toHaveLength(0);

    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });
  test("a re-entry buffered near the dip boundary keeps the gathering continuous", async () => {
    const startedAt = Date.parse("2026-12-11T08:00:00Z");
    const leftAt = startedAt + 35 * MINUTE_MS;
    const clock = new FakeClock(new Date(leftAt));
    const engineDeps = {
      ...deps,
      clock,
      eventBus: new MemoryEventBus(),
      capStore: new MemoryRewardCapStore(clock),
      logger: { info() {}, warn() {}, error() {} },
    };
    const owner = await makeUser(deps.db, "dip_owner");
    const member = await makeUser(deps.db, "dip_member");
    const returning = await makeUser(deps.db, "dip_return");
    const spaceId = await makeSpace(deps.db, owner);
    await deps.db.insert(s.spaceMembers).values([
      { spaceId, userId: member, role: "member" },
      { spaceId, userId: returning, role: "member" },
    ]);
    const [zone] = await deps.db
      .insert(s.zones)
      .values({ spaceId, zoneKey: "dip", name: "Dip test", mode: "talk", privacy: "open" })
      .returning({ id: s.zones.id });
    if (!zone) throw new Error("Fixture zone missing");
    const zoneId = zone.id;
    const firstVisitId = Bun.randomUUIDv7();
    await deps.db.insert(s.zoneVisits).values(
      [owner, member, returning].map((userId) => ({
        id: userId === returning ? firstVisitId : Bun.randomUUIDv7(),
        spaceId,
        zoneId,
        userId,
        enteredAt: new Date(startedAt),
        lastSeenAt: new Date(leftAt),
        leftAt: userId === returning ? new Date(leftAt) : null,
      })),
    );
    await recordGatheringCheck(engineDeps, firstVisitId, leftAt);
    clock.set(new Date(leftAt + 2 * MINUTE_MS + 1));
    expect(await runGatheringCheck(engineDeps, firstVisitId)).toEqual([]);
    expect(await deps.db.select().from(s.gatherings).where(eq(s.gatherings.zoneId, zoneId))).toHaveLength(0);

    const nextVisitId = Bun.randomUUIDv7();
    const returnedAt = new Date(leftAt + 2 * MINUTE_MS - 100);
    await deps.db.insert(s.zoneVisits).values({
      id: nextVisitId,
      spaceId,
      zoneId,
      userId: returning,
      enteredAt: returnedAt,
      lastSeenAt: returnedAt,
    });
    clock.set(new Date(gatheringCheckDueAt(leftAt)));
    expect(await runGatheringCheck(engineDeps, firstVisitId)).toEqual([]);

    const endedAt = leftAt + 35 * MINUTE_MS;
    await deps.db
      .update(s.zoneVisits)
      .set({ leftAt: new Date(endedAt) })
      .where(eq(s.zoneVisits.id, nextVisitId));
    await recordGatheringCheck(engineDeps, nextVisitId, endedAt);
    clock.set(new Date(gatheringCheckDueAt(endedAt)));
    const closed = await runGatheringCheck(engineDeps, nextVisitId);
    expect(closed).toHaveLength(1);
    expect(closed[0]).toMatchObject({ startedAt, endedAt });
    const payouts = await deps.db.select().from(s.wallets).where(eq(s.wallets.userId, returning));
    expect(payouts.find((wallet) => wallet.currency === "coin")?.balance).toBe(12);
  });
});
