import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import {
  FakeClock,
  FakeNotifier,
  MemoryEventBus,
  MemoryJobQueue,
  MemoryPresenceStore,
  MemoryRewardCapStore,
  randomIds,
} from "@xom/adapters";
import { MINUTE_MS } from "@xom/core/rules";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { SQL } from "bun";
import { registerConsumers, startConsumers, type WorkerDeps } from "#src/consumer.ts";
import { consumers } from "#src/consumers/index.ts";
import { startGatheringCloseJob } from "#src/jobs/gathering-close.ts";
import { countEndedMeetups } from "#src/jobs/meetup-attendance.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_worker_test"}_rewards`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const quiet = { info() {}, warn() {}, error() {} };

let db: Db;
let client: SQL;
let closeDb: () => Promise<void>;

async function recreateDb() {
  const admin = new SQL(ADMIN);
  await admin.unsafe(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB}'`);
  await admin.unsafe(`DROP DATABASE IF EXISTS "${DB}"`);
  await admin.unsafe(`CREATE DATABASE "${DB}"`);
  await admin.close();
}

beforeAll(async () => {
  await recreateDb();
  const url = new URL(ADMIN);
  url.pathname = `/${DB}`;
  await runMigrations(url.toString());
  const conn = createDb(url.toString());
  db = conn.db;
  client = conn.client;
  closeDb = conn.close;
});

afterAll(async () => {
  await closeDb();
  const admin = new SQL(ADMIN);
  await admin.unsafe(`SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${DB}'`);
  await admin.unsafe(`DROP DATABASE IF EXISTS "${DB}"`);
  await admin.close();
});

async function waitFor(cond: () => Promise<boolean> | boolean) {
  const start = Date.now();
  while (!(await cond())) {
    if (Date.now() - start > 3000) throw new Error("timeout");
    await new Promise((r) => setTimeout(r, 15));
  }
}

describe("worker reward consumers", () => {
  test("two nearby exits schedule separate checks and reward edits delivered before gathering closure", async () => {
    const t0 = Date.parse("2026-12-10T09:00:00Z");
    const clock = new FakeClock(new Date(t0 + 35 * MINUTE_MS));
    const bus = new MemoryEventBus({ retryDelayMs: 10 });
    const jobQueue = new MemoryJobQueue();
    const capStore = new MemoryRewardCapStore(clock);

    const makeUser = async (tag: string) => {
      const id = Bun.randomUUIDv7();
      await db.insert(schema.users).values({
        id,
        handle: `${tag}_${id.slice(-6)}`,
        email: `${tag}_${id.slice(-6)}@ex.vn`,
        displayName: tag,
        createdAt: new Date(t0 - 10 * 24 * 3600_000),
      });
      return id;
    };

    const [a, b, c, d] = await Promise.all([makeUser("wa"), makeUser("wb"), makeUser("wc"), makeUser("wd")]);
    const spaceId = Bun.randomUUIDv7();
    await db.transaction(async (tx) => {
      await tx.insert(schema.spaces).values({
        id: spaceId,
        name: "Xóm Worker",
        templateKey: "team_office",
        createdBy: a,
      });
      await tx.insert(schema.spaceMembers).values([
        { spaceId, userId: a, role: "owner" },
        { spaceId, userId: b, role: "member" },
        { spaceId, userId: c, role: "member" },
        { spaceId, userId: d, role: "member" },
      ]);
    });
    const [zone] = await db
      .insert(schema.zones)
      .values({ spaceId, zoneKey: "worker-room", name: "Phòng Worker", mode: "talk", privacy: "open" })
      .returning();
    const zoneId = zone!.id;

    const [firstExit, secondExit] = await db
      .insert(schema.zoneVisits)
      .values(
        [a, b, c, d].map((userId, index) => ({
          spaceId,
          zoneId,
          userId,
          enteredAt: new Date(t0),
          lastSeenAt: new Date(t0 + 35 * MINUTE_MS),
          leftAt: index < 2 ? new Date(t0 + (35 + index) * MINUTE_MS) : null,
        })),
      )
      .returning();

    const deps: WorkerDeps = {
      db,
      clock,
      ids: randomIds,
      eventBus: bus,
      capStore,
      jobQueue,
      notifier: new FakeNotifier(),
      presenceStore: new MemoryPresenceStore(clock),
      logger: quiet,
    };

    const h = await startConsumers(bus, registerConsumers(consumers), deps, "worker-test");
    const jh = await startGatheringCloseJob(jobQueue, deps, quiet);
    const collabDocId = Bun.randomUUIDv7();
    const collabEvent: BusEvent = {
      busEventId: Bun.randomUUIDv7(),
      type: "collab.contributed",
      v: 1,
      t: t0 + 15 * MINUTE_MS,
      spaceId,
      data: {
        collabDocId,
        kind: "board",
        userId: a,
        zoneId,
      },
    };
    const collabDocName = `space/${spaceId}/board/${collabDocId}`;
    await db.insert(schema.collabDocs).values({
      name: collabDocName,
      spaceId,
      kind: "board",
      yjsState: Buffer.from([1]),
    });
    await db.insert(schema.collabRewardUpdates).values(
      Array.from({ length: 20 }, (_, index) => ({
        collabDocName,
        spaceId,
        zoneId,
        userId: a,
        updatedAt: new Date(collabEvent.t - index),
        busEventId: collabEvent.busEventId,
      })),
    );
    try {
      await bus.publish(collabEvent);
      for (const visit of [firstExit, secondExit]) {
        if (!visit?.leftAt) throw new Error("Fixture exit missing");
        const exitAt = visit.leftAt.getTime();
        clock.set(new Date(exitAt));
        await bus.publish({
          busEventId: visit.id,
          type: "zone.left",
          v: 1,
          t: exitAt,
          spaceId,
          data: { zoneVisitId: visit.id, zoneId, userId: visit.userId, enteredAt: t0, leftAt: exitAt },
        });
      }
      await waitFor(() => jobQueue.enqueued().length === 2);
      expect(jobQueue.enqueued().map((job) => job.id)).toEqual([
        `gathering:${firstExit?.id}`,
        `gathering:${secondExit?.id}`,
      ]);
      await jobQueue.drain();
      expect(jobQueue.failed()).toEqual([]);
      expect(await db.select().from(schema.wallets)).toHaveLength(0);
      expect(
        (await db.select().from(schema.gatheringChecks)).filter((check) => !check.completedAt),
      ).toHaveLength(2);

      clock.set(new Date(t0 + 38 * MINUTE_MS));
      await waitFor(async () =>
        (await db.select().from(schema.gatheringChecks)).some((check) => check.completedAt !== null),
      );
      expect(await db.select().from(schema.gatherings)).toHaveLength(0);

      clock.set(new Date(t0 + 38 * MINUTE_MS + 1001));
      await waitFor(async () =>
        (await db.select().from(schema.gatheringChecks)).every((check) => check.completedAt !== null),
      );
      const gatherings = await db.select().from(schema.gatherings);
      expect(gatherings.map(({ endedAt }) => endedAt?.getTime())).toEqual([t0 + 36 * MINUTE_MS]);
      const walletsA = (await db.select().from(schema.wallets)).filter((w) => w.userId === a);
      expect(walletsA.find((w) => w.currency === "coin")?.balance).toBe(16);
      expect(walletsA.find((w) => w.currency === "xp")?.balance).toBe(20);
    } finally {
      await Promise.all([h.stop(), jh.stop()]);
    }
  }, 10_000);

  test("recovery scans back off when PostgreSQL is unavailable and resume afterward", async () => {
    const clock = new FakeClock(new Date("2026-12-10T09:00:00Z"));
    const logger = { ...quiet };
    const errors = spyOn(logger, "error");
    const select = spyOn(db, "select");
    const unavailable = () => {
      throw new Error("PostgreSQL connection unavailable");
    };
    select.mockImplementationOnce(unavailable).mockImplementationOnce(unavailable);
    const recovery = await startGatheringCloseJob(
      new MemoryJobQueue(),
      {
        db,
        clock,
        ids: randomIds,
        eventBus: new MemoryEventBus(),
        capStore: new MemoryRewardCapStore(clock),
      },
      logger,
    );
    try {
      await waitFor(() => errors.mock.calls.length === 1);
      clock.advance(4_999);
      await Bun.sleep(1_100);
      expect(select).toHaveBeenCalledTimes(1);
      clock.advance(1);

      await waitFor(() => errors.mock.calls.length === 2);
      clock.advance(9_999);
      await Bun.sleep(1_100);
      expect(select).toHaveBeenCalledTimes(2);
      clock.advance(1);
      await waitFor(() => select.mock.calls.length === 3);
    } finally {
      await recovery.stop();
      select.mockRestore();
    }
    expect(errors).toHaveBeenCalledTimes(2);
  }, 10_000);
});

describe("focus reward consumer", () => {
  test("pays counted work per local day and only once when delivered twice", async () => {
    const boundary = Date.parse("2026-12-13T17:00:00Z");
    const startedAt = boundary - 2 * MINUTE_MS;
    const endedAt = boundary + 5 * MINUTE_MS;
    const clock = new FakeClock(new Date(endedAt));
    const bus = new MemoryEventBus();
    const userId = Bun.randomUUIDv7();
    const spaceId = Bun.randomUUIDv7();
    const focusSessionId = Bun.randomUUIDv7();
    await db.insert(schema.users).values({
      id: userId,
      handle: `focus_${userId.slice(-6)}`,
      email: `focus_${userId.slice(-6)}@ex.vn`,
      displayName: "Focus Tester",
      createdAt: new Date(boundary - 10 * 24 * 60 * MINUTE_MS),
    });
    await db.insert(schema.userSettings).values({
      userId,
      settings: { timeZone: "Asia/Ho_Chi_Minh" },
    });
    await db.transaction(async (tx) => {
      await tx.insert(schema.spaces).values({
        id: spaceId,
        name: "Focus Reward",
        templateKey: "team_office",
        createdBy: userId,
      });
      await tx.insert(schema.spaceMembers).values({ spaceId, userId, role: "owner" });
    });
    const priorStartedAt = startedAt - 3.5 * MINUTE_MS;
    await db.insert(schema.focusSessions).values([
      {
        id: Bun.randomUUIDv7(),
        userId,
        spaceId,
        rhythm: "free",
        startedAt: new Date(priorStartedAt),
        lastConfirmedAt: new Date(priorStartedAt),
        endedAt: new Date(startedAt),
        endReason: "stopped",
        focusedSeconds: 210,
      },
      {
        id: focusSessionId,
        userId,
        spaceId,
        rhythm: "free",
        startedAt: new Date(startedAt),
        lastConfirmedAt: new Date(startedAt),
        endedAt: new Date(endedAt),
        endReason: "stopped",
        focusedSeconds: 420,
        cameraFocusSeconds: 600,
      },
    ]);

    const deps: WorkerDeps = {
      db,
      clock,
      ids: randomIds,
      eventBus: bus,
      capStore: new MemoryRewardCapStore(clock),
      notifier: new FakeNotifier(),
      presenceStore: new MemoryPresenceStore(clock),
      logger: quiet,
    };
    const focus = consumers.find(({ name }) => name === "focus-rewards");
    if (!focus) throw new Error("Focus consumer is not registered");
    const event = {
      busEventId: focusSessionId,
      type: "focus.ended",
      v: 1,
      t: endedAt,
      spaceId,
      data: {
        focusSessionId,
        userId,
        rhythm: "free",
        startedAt,
        endedAt,
        focusedMinutes: 7,
        reason: "stopped",
      },
    } satisfies BusEvent;
    const h = await startConsumers(bus, registerConsumers([focus]), deps, "focus-test");
    try {
      await bus.publish(event);
      const keys = async () =>
        (await db.select().from(schema.ledgerEntries))
          .map(({ idempotencyKey }) => idempotencyKey)
          .filter((key) => key?.startsWith(`focus:${focusSessionId}:${userId}:`))
          .sort();
      await waitFor(async () => (await keys()).length === 4);
      await bus.publish({ ...event, busEventId: Bun.randomUUIDv7() });
      await focus.handle(event as never, deps);
      expect(await keys()).toEqual(
        ["2026-12-13", "2026-12-14"].flatMap((day) =>
          ["user", "xp"].map((wallet) => `focus:${focusSessionId}:${userId}:${day}:${wallet}`),
        ),
      );
      const wallets = (await db.select().from(schema.wallets)).filter((wallet) => wallet.userId === userId);
      expect(wallets.find(({ currency }) => currency === "coin")?.balance).toBe(2);
      expect(wallets.find(({ currency }) => currency === "xp")?.balance).toBe(2);
    } finally {
      await h.stop();
    }
  });
});

describe("daily Focus accounting across spaces", () => {
  test.each([
    {
      label: "normal account after leaving its first space",
      daysOld: 10,
      first: 300,
      second: 60,
      guest: false,
      totals: [48, 48],
    },
    {
      label: "new account at its 120-minute cap",
      daysOld: 1,
      first: 120,
      second: 60,
      guest: false,
      totals: [24, 24],
    },
    { label: "guest does not earn", daysOld: 10, first: 30, second: 30, guest: true, totals: [0, 0] },
    {
      label: "fractional carry across spaces",
      daysOld: 10,
      first: 2.5,
      second: 2.5,
      guest: false,
      totals: [0, 1],
    },
  ])("$label", async ({ daysOld, first, second, guest, totals }) => {
    const start = Date.parse("2026-12-12T08:00:00Z");
    const clock = new FakeClock(new Date(start + (first + second) * MINUTE_MS));
    const userId = Bun.randomUUIDv7();
    const tag = userId.slice(-12);
    const spaceIds = [Bun.randomUUIDv7(), Bun.randomUUIDv7()];
    await db.insert(schema.users).values({
      id: userId,
      handle: `focus_${tag}`,
      email: `focus_${tag}@ex.vn`,
      displayName: "Focus Tester",
      createdAt: new Date(start - daysOld * 24 * 60 * MINUTE_MS),
    });
    await db.insert(schema.userSettings).values({ userId, settings: { timeZone: "UTC" } });
    const ownerId = Bun.randomUUIDv7();
    await db.insert(schema.users).values({
      id: ownerId,
      handle: `owner_${tag}`,
      email: `owner_${tag}@ex.vn`,
      displayName: "Space Owner",
    });
    await db.transaction(async (tx) => {
      for (const spaceId of spaceIds) {
        await tx.insert(schema.spaces).values({
          id: spaceId,
          name: "Focus daily accounting",
          templateKey: "team_office",
          createdBy: ownerId,
        });
        await tx.insert(schema.spaceMembers).values([
          { spaceId, userId: ownerId, role: "owner" },
          { spaceId, userId, role: guest ? "guest" : "member" },
        ]);
      }
    });

    const deps: WorkerDeps = {
      db,
      clock,
      ids: randomIds,
      eventBus: new MemoryEventBus(),
      capStore: new MemoryRewardCapStore(clock),
      notifier: new FakeNotifier(),
      presenceStore: new MemoryPresenceStore(clock),
      logger: quiet,
    };
    const focus = consumers.find(({ name }) => name === "focus-rewards");
    if (!focus) throw new Error("Focus consumer is not registered");

    let startedAt = start;
    for (const [index, minutes] of [first, second].entries()) {
      const spaceId = spaceIds[index]!;
      const endedAt = startedAt + minutes * MINUTE_MS;
      const focusSessionId = Bun.randomUUIDv7();
      await db.insert(schema.focusSessions).values({
        id: focusSessionId,
        userId,
        spaceId,
        rhythm: "free",
        startedAt: new Date(startedAt),
        lastConfirmedAt: new Date(startedAt),
        endedAt: new Date(endedAt),
        endReason: "stopped",
        focusedSeconds: minutes * 60,
      });
      const event = {
        busEventId: focusSessionId,
        type: "focus.ended",
        v: 1,
        t: endedAt,
        spaceId,
        data: {
          focusSessionId,
          userId,
          rhythm: "free",
          startedAt,
          endedAt,
          focusedMinutes: Math.floor(minutes),
          reason: "stopped",
        },
      } satisfies BusEvent;
      await focus.handle(event as never, deps);
      const wallets = (await db.select().from(schema.wallets)).filter((wallet) => wallet.userId === userId);
      expect(wallets.find(({ currency }) => currency === "xp")?.balance ?? 0).toBe(totals[index]!);
      if (guest) expect(wallets).toEqual([]);
      if (index === 0 && !guest) {
        await client`DELETE FROM space_members WHERE space_id = ${spaceId} AND user_id = ${userId}`;
      }
      startedAt = endedAt;
    }
  });
});

describe("meetup reward consumer", () => {
  test("an ended event pays punctuality and the host once, also when delivered twice", async () => {
    const startsAt = new Date("2026-12-16T02:00:00Z");
    const endsAt = new Date("2026-12-16T03:00:00Z");
    const clock = new FakeClock(new Date("2026-12-16T03:01:00Z"));
    const bus = new MemoryEventBus();
    const people = Array.from({ length: 6 }, () => Bun.randomUUIDv7());
    const [hostId] = people as [string];
    const [spaceId, zoneId, meetupId] = [Bun.randomUUIDv7(), Bun.randomUUIDv7(), Bun.randomUUIDv7()];
    await db.insert(schema.users).values(
      people.map((id, index) => ({
        id,
        handle: `meetup_${index}`,
        email: `meetup_${index}@ex.vn`,
        displayName: "Meetup",
        createdAt: new Date("2026-12-01T00:00:00Z"),
      })),
    );
    await db.transaction(async (tx) => {
      await tx
        .insert(schema.spaces)
        .values({ id: spaceId, name: "Meetup", templateKey: "team_office", createdBy: hostId });
      await tx.insert(schema.spaceMembers).values(
        people.map((userId) => ({
          spaceId,
          userId,
          role: userId === hostId ? ("owner" as const) : ("member" as const),
        })),
      );
    });
    await db.insert(schema.zones).values({ id: zoneId, spaceId, zoneKey: "meetup", name: "Phòng" });
    await db.insert(schema.meetups).values({
      id: meetupId,
      spaceId,
      zoneId,
      hostId,
      title: "Họp",
      startsAt,
      endsAt,
      reserveZone: true,
    });
    await db.insert(schema.meetupRsvps).values({ meetupId, userId: people[1]!, answer: "yes" });
    await db.insert(schema.zoneVisits).values(
      people.map((userId) => ({
        spaceId,
        zoneId,
        userId,
        enteredAt: startsAt,
        lastSeenAt: endsAt,
        leftAt: endsAt,
      })),
    );
    const deps: WorkerDeps = {
      db,
      clock,
      ids: randomIds,
      eventBus: bus,
      capStore: new MemoryRewardCapStore(clock),
      notifier: new FakeNotifier(),
      presenceStore: new MemoryPresenceStore(clock),
      logger: quiet,
    };
    const ended: BusEvent[] = [];
    const listener = await bus.subscribe(
      { group: "test", consumer: "test", types: ["meetup.ended"] },
      async (event) => void ended.push(event),
    );
    const consumer = await startConsumers(bus, registerConsumers(consumers), deps, "worker-meetup-test");
    const xp = async () =>
      (await db.select().from(schema.wallets))
        .filter((wallet) => wallet.currency === "xp" && people.includes(wallet.userId ?? ""))
        .map(({ userId, balance }) => [userId, balance])
        .toSorted();
    try {
      await countEndedMeetups(deps, quiet);
      await waitFor(async () => (await xp()).length === 2);
      await bus.publish(ended[0]!);
      await waitFor(() => ended.length === 2);
      await Bun.sleep(50);
      expect(await xp()).toEqual(
        [
          [hostId, 30],
          [people[1]!, 5],
        ].toSorted(),
      );
    } finally {
      await Promise.all([consumer.stop(), listener.stop()]);
    }
  });
});
