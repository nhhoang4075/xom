import { describe, expect, spyOn, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryRewardCapStore } from "@xom/adapters";
import type { Logger } from "@xom/core/ports/logger";
import { DAY_MS, MINUTE_MS, rewardIdempotencyKey } from "@xom/core/rules";
import { boardDocName } from "@xom/core/rules/collab-doc-name";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { eq, sql } from "drizzle-orm";
import { rewardCollabContribution } from "#src/economy/collab-rewards.ts";
import {
  gatheringCheckDueAt,
  recordGatheringCheck,
  runGatheringCheck,
} from "#src/economy/gathering-checks.ts";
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

async function setupGatheringCheck() {
  const reward = await setupReward();
  const { db } = reward.engineDeps;
  const spaceId = await makeSpace(db, reward.userId);
  const memberIds = await Promise.all([makeUser(db, "recoverymember"), makeUser(db, "recoverymember")]);
  await db
    .insert(schema.spaceMembers)
    .values(memberIds.map((userId) => ({ spaceId, userId, role: "member" as const })));
  const zoneId = Bun.randomUUIDv7();
  await db
    .insert(schema.zones)
    .values({ id: zoneId, spaceId, zoneKey: "gathering-recovery", name: "Gathering" });
  const [visit] = await db
    .insert(schema.zoneVisits)
    .values(
      [reward.userId, ...memberIds].map((userId) => ({
        spaceId,
        zoneId,
        userId,
        enteredAt: new Date(atMs - 35 * MINUTE_MS),
        lastSeenAt: date,
        leftAt: date,
      })),
    )
    .returning({ id: schema.zoneVisits.id });
  if (!visit) throw new Error("Gathering visit missing");
  const logger: Logger = { info() {}, warn() {}, error() {} };
  const checkDeps = { ...reward.engineDeps, logger };
  await recordGatheringCheck(checkDeps, visit.id, atMs);
  reward.clock.set(new Date(gatheringCheckDueAt(atMs)));
  return { ...reward, checkDeps, spaceId, zoneId, zoneVisitId: visit.id, memberIds, logger };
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

  test("a rolled-back reward uses its retained amount after the deadline and pays once", async () => {
    const { userId, capStore, clock, engineDeps } = await setupReward();
    const expiresAtMs = atMs + 5 * DAY_MS;
    const input = { ...gatheringReward(userId), expiresAtMs };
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
    clock.set(new Date(expiresAtMs));
    const reserve = spyOn(capStore, "reserve");
    expect(await applyCappedReward(engineDeps, input)).toEqual({
      userCoins: 2,
      fundCoins: 0,
      xp: 2,
      cappedCoins: 2,
      replayed: false,
    });
    expect(await applyCappedReward(engineDeps, input)).toMatchObject({ cappedCoins: 2, replayed: true });
    const reward = await readReward(deps.db, input.idempotencyKey);
    expect(reward?.entries.map(({ entry }) => entry.delta)).toEqual([2, 2]);
    expect(await capStore.get(`${coinsKey}:retained`)).toBe(150);
    expect(await capStore.get(`${countKey}:retained`)).toBe(1);
    expect(reserve).not.toHaveBeenCalled();
  });

  test("an expired reward without a receipt produces no ledger entries or counter changes", async () => {
    const { userId, capStore, clock, engineDeps } = await setupReward();
    const expiresAtMs = atMs + 5 * DAY_MS;
    const input = { ...gatheringReward(userId), expiresAtMs };
    clock.set(new Date(expiresAtMs));

    const reserve = spyOn(capStore, "reserve");
    expect(await applyCappedReward(engineDeps, input)).toEqual({
      userCoins: 0,
      fundCoins: 0,
      xp: 0,
      cappedCoins: 0,
      replayed: false,
      expired: true,
    });
    expect(reserve).not.toHaveBeenCalled();
    expect(await capStore.readReceipt(`cap:${input.idempotencyKey}:receipt`)).toBeNull();
    expect(await capStore.get(`${dailyCapKey(userId, atMs, timeZone, "coins")}:retained`)).toBe(0);
    expect(await readReward(deps.db, input.idempotencyKey)).toBeNull();
  });

  test("a zero receipt becomes a durable examination after the deadline", async () => {
    const { userId, capStore, clock, engineDeps } = await setupReward();
    const expiresAtMs = atMs + 5 * DAY_MS;
    const input = { ...gatheringReward(userId), expiresAtMs };
    await capStore.add(dailyCapKey(userId, atMs, timeZone, "coins"), 150, DAILY_CAP_TTL_SECONDS);
    const interrupted = spyOn(deps.db, "transaction").mockRejectedValueOnce(
      new Error("examination interrupted"),
    );
    try {
      await expect(applyCappedReward(engineDeps, input)).rejects.toThrow("examination interrupted");
    } finally {
      interrupted.mockRestore();
    }

    expect(await capStore.readReceipt(`cap:${input.idempotencyKey}:receipt`)).toBe(0);
    clock.set(new Date(expiresAtMs));
    const reserve = spyOn(capStore, "reserve");
    expect(await applyCappedReward(engineDeps, input)).toEqual({
      userCoins: 0,
      fundCoins: 0,
      xp: 0,
      cappedCoins: 0,
      replayed: true,
    });
    expect(reserve).not.toHaveBeenCalled();
    expect(
      await deps.db
        .select()
        .from(schema.rewardExaminations)
        .where(eq(schema.rewardExaminations.idempotencyKey, input.idempotencyKey)),
    ).toHaveLength(1);
    expect(await readReward(deps.db, input.idempotencyKey)).toBeNull();
  });

  test.each([
    ["recovers the reserved reward after the deadline", 0, 15],
    ["abandons an expired receipt", 4 * DAY_MS, 0],
  ] as const)("a pending gathering check %s", async (_case, timePastDeadline, receiptAmount) => {
    const { userId, capStore, clock, eventBus, checkDeps, spaceId, zoneId, zoneVisitId, memberIds, logger } =
      await setupGatheringCheck();
    const { db } = checkDeps;
    const warning = spyOn(logger, "warn");
    const reserve = spyOn(capStore, "reserve");
    const publish = spyOn(eventBus, "publish");
    const run = () => runGatheringCheck(checkDeps, zoneVisitId);
    const checkRows = () =>
      db.select().from(schema.gatheringChecks).where(eq(schema.gatheringChecks.zoneVisitId, zoneVisitId));
    const expiresAt = atMs + 5 * DAY_MS;
    let attempts = 2;
    let terminalAt = new Date(expiresAt + timePastDeadline);
    let receiptKey: string;
    let retainedCoinKey: string;
    await db.execute(sql`ALTER TABLE ledger_entries ADD CONSTRAINT gathering_reward_unavailable
      CHECK (reason NOT IN ('gathering', 'collab_contribution')) NOT VALID`);
    try {
      await expect(run()).rejects.toThrow('Failed query: insert into "ledger_entries"');
      expect(reserve).toHaveBeenCalledTimes(1);
      const firstReservation = reserve.mock.calls[0]?.[0];
      if (!firstReservation?.coins?.retained) throw new Error("Initial gathering cap reservation missing");
      receiptKey = firstReservation.receipt.key;
      retainedCoinKey = firstReservation.coins.retained.key;
      expect(await capStore.get(receiptKey)).toBe(15);
      expect(await capStore.get(retainedCoinKey)).toBe(15);

      clock.set(new Date(expiresAt - 1));
      await expect(run()).rejects.toThrow('Failed query: insert into "ledger_entries"');
      expect(reserve).toHaveBeenCalledTimes(2);
      expect((await checkRows())[0]).toMatchObject({
        dueAt: new Date(expiresAt),
        completedAt: null,
        attempts: 2,
      });
      expect(warning).not.toHaveBeenCalled();
      if (receiptAmount > 0) {
        const contributorId = [userId, ...memberIds].find(
          (id) => dailyCapKey(id, atMs, timeZone, "coins") !== firstReservation.coins?.key,
        );
        if (!contributorId) throw new Error("Whiteboard contributor missing");
        const collabDocName = boardDocName(spaceId, Bun.randomUUIDv7());
        const sourceBusEventId = Bun.randomUUIDv7();
        await db
          .insert(schema.collabDocs)
          .values({ name: collabDocName, spaceId, kind: "board", yjsState: Uint8Array.of(1) });
        await db.insert(schema.collabRewardUpdates).values(
          Array.from({ length: 20 }, () => ({
            collabDocName,
            spaceId,
            zoneId,
            userId: contributorId,
            updatedAt: new Date(atMs - MINUTE_MS),
            busEventId: sourceBusEventId,
          })),
        );
        await expect(
          rewardCollabContribution(checkDeps, { spaceId, zoneId, userId: contributorId, sourceBusEventId }),
        ).rejects.toThrow('Failed query: insert into "ledger_entries"');
        expect(reserve).toHaveBeenCalledTimes(3);

        clock.set(terminalAt);
        await expect(run()).rejects.toThrow('Failed query: insert into "ledger_entries"');
        attempts++;
        terminalAt = new Date(expiresAt + 20_000);
        expect((await checkRows())[0]).toMatchObject({ dueAt: terminalAt, completedAt: null, attempts });
        expect(warning).not.toHaveBeenCalled();
      }
    } finally {
      await db.execute(sql`ALTER TABLE ledger_entries DROP CONSTRAINT gathering_reward_unavailable`);
    }

    const rows = await db.select().from(schema.gatherings).where(eq(schema.gatherings.zoneId, zoneId));
    expect(rows).toHaveLength(1);
    const [gathering] = rows;
    if (!gathering) throw new Error("Persisted gathering missing");
    const ledger = () =>
      db.select().from(schema.ledgerEntries).where(eq(schema.ledgerEntries.refId, gathering.id));
    expect(await ledger()).toEqual([]);

    clock.set(terminalAt);
    expect(await capStore.get(receiptKey)).toBe(receiptAmount);
    expect(await capStore.get(retainedCoinKey)).toBe(receiptAmount);
    publish.mockClear();
    const closed = (await Promise.all([run(), run()])).flat();
    expect(closed).toHaveLength(receiptAmount > 0 ? 1 : 0);
    expect((await checkRows())[0]).toMatchObject({ completedAt: terminalAt, attempts });
    expect(await capStore.get(retainedCoinKey)).toBe(receiptAmount);
    clock.advance(DAY_MS);
    expect(await run()).toEqual([]);
    expect((await checkRows())[0]?.completedAt).toEqual(terminalAt);
    expect(reserve).toHaveBeenCalledTimes(receiptAmount > 0 ? 3 : 2);
    const entries = await ledger();
    expect(entries.map(({ delta }) => delta).sort((a, b) => a - b)).toEqual(
      receiptAmount > 0 ? [1, 3, 4, 5, 12, 15] : [],
    );
    if (receiptAmount > 0) {
      expect(publish.mock.calls.some(([busEvent]) => busEvent.type === "reward.granted")).toBe(true);
    } else {
      expect(new Set(publish.mock.calls.map(([busEvent]) => busEvent.type))).toEqual(
        new Set(["gathering.ended"]),
      );
    }
    expect(warning).toHaveBeenCalledTimes(1);
    expect(warning).toHaveBeenCalledWith(
      "Gathering check abandoned after its deadline",
      expect.objectContaining({ zoneVisitId, expiresAt: new Date(expiresAt) }),
    );
  });

  test("expired gathering checks publish already persisted gatherings without admitting new rewards", async () => {
    const { capStore, clock, eventBus, checkDeps, zoneId, zoneVisitId } = await setupGatheringCheck();
    const publish = spyOn(eventBus, "publish").mockRejectedValueOnce(
      new Error("gathering publication interrupted"),
    );
    const reserve = spyOn(capStore, "reserve");
    const run = () => runGatheringCheck(checkDeps, zoneVisitId);
    const published: BusEvent[] = [];
    const subscription = await eventBus.subscribe(
      { group: "gathering", consumer: "test" },
      async (busEvent) => {
        published.push(busEvent);
      },
    );
    try {
      await expect(run()).rejects.toThrow("gathering publication interrupted");
      const [gathering] = await checkDeps.db
        .select()
        .from(schema.gatherings)
        .where(eq(schema.gatherings.zoneId, zoneId));
      if (!gathering) throw new Error("Persisted gathering missing");
      expect(published).toEqual([]);

      clock.set(new Date(atMs + 5 * DAY_MS));
      await run();
      await run();
      expect(publish.mock.calls.map(([busEvent]) => busEvent.busEventId)).toEqual([
        gathering.id,
        gathering.id,
      ]);
      expect(published).toMatchObject([{ busEventId: gathering.id, type: "gathering.ended" }]);
      expect(reserve).not.toHaveBeenCalled();
    } finally {
      await subscription.stop();
    }
  });

  test("an admitted reward uses its reservation when the clock crosses the deadline immediately after reserve", async () => {
    const { userId, clock, capStore, engineDeps } = await setupReward();
    const expiresAtMs = atMs + 5 * DAY_MS;
    const input = { ...gatheringReward(userId), expiresAtMs };
    const reserve = capStore.reserve.bind(capStore);
    spyOn(capStore, "reserve").mockImplementationOnce(async (reservation, calculate) => {
      const result = await reserve(reservation, calculate);
      clock.advance(1);
      return result;
    });

    clock.set(new Date(expiresAtMs - 1));
    expect(await applyCappedReward(engineDeps, input)).toMatchObject({ cappedCoins: 15, replayed: false });
    expect(clock.now()).toEqual(new Date(expiresAtMs));
    expect(await readReward(deps.db, input.idempotencyKey)).toMatchObject({
      result: { userCoins: 15, xp: 15 },
    });
  });

  test("an admitted gathering reward publishes when the ledger commit crosses the deadline", async () => {
    const { userId, clock, eventBus, engineDeps } = await setupReward();
    const expiresAtMs = atMs + 5 * DAY_MS;
    const input = { ...gatheringReward(userId), expiresAtMs };
    const { db } = engineDeps;
    const publish = spyOn(eventBus, "publish");
    const runTransaction = db.transaction.bind(db);
    const ledger = spyOn(db, "transaction").mockImplementationOnce((write) =>
      runTransaction(async (tx) => {
        const result = await write(tx);
        clock.advance(1);
        return result;
      }),
    );

    clock.set(new Date(expiresAtMs - 1));
    try {
      expect(await applyCappedReward(engineDeps, input)).toEqual({
        userCoins: 15,
        fundCoins: 0,
        xp: 15,
        cappedCoins: 15,
        replayed: false,
      });
    } finally {
      ledger.mockRestore();
    }
    expect(clock.now()).toEqual(new Date(expiresAtMs));
    expect(await readReward(db, input.idempotencyKey)).toMatchObject({ result: { userCoins: 15, xp: 15 } });
    expect(publish.mock.calls.map(([busEvent]) => busEvent.type)).toEqual([
      "reward.granted",
      "wallet.changed",
      "wallet.changed",
    ]);
  });

  test("redelivery after a ledger commit resumes publication without duplicate bus events or cap charges", async () => {
    const { userId, eventBus, clock, engineDeps } = await setupReward();
    const input = {
      ...gatheringReward(userId, await makeSpace(deps.db, userId)),
      expiresAtMs: atMs + 5 * DAY_MS,
    };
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

        clock.set(new Date(input.expiresAtMs));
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
