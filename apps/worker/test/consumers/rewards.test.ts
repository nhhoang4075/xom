import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryJobQueue, MemoryRewardCapStore, randomIds } from "@xom/adapters";
import { MINUTE_MS } from "@xom/core/rules";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { SQL } from "bun";
import { registerConsumers, startConsumers, type WorkerDeps } from "#src/consumer.ts";
import { consumers } from "#src/consumers/index.ts";
import { startGatheringCloseJob } from "#src/jobs/gathering-close.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_worker_test"}_rewards`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const quiet = { info() {}, warn() {}, error() {} };

let db: Db;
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
  test("zone.left closes ended gatherings and collab.contributed awards collab_contribution", async () => {
    const t0 = Date.parse("2026-12-10T09:00:00Z");
    const clock = new FakeClock(new Date(t0 + 40 * MINUTE_MS));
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

    const [a, b, c] = await Promise.all([makeUser("wa"), makeUser("wb"), makeUser("wc")]);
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
      ]);
    });
    const [zone] = await db
      .insert(schema.zones)
      .values({ spaceId, zoneKey: "worker-room", name: "Phòng Worker", mode: "talk", privacy: "open" })
      .returning();
    const zoneId = zone!.id;

    const endAt = new Date(t0 + 35 * MINUTE_MS);
    await db.insert(schema.zoneVisits).values(
      [a, b, c].map((userId) => ({
        spaceId,
        zoneId,
        userId,
        enteredAt: new Date(t0),
        lastSeenAt: endAt,
        leftAt: endAt,
      })),
    );

    const deps: WorkerDeps = {
      db,
      clock,
      ids: randomIds,
      eventBus: bus,
      capStore,
      jobQueue,
      logger: quiet,
    };

    const h = await startConsumers(bus, registerConsumers(consumers), deps, "worker-test");
    const jh = await startGatheringCloseJob(jobQueue, deps, quiet);

    const leftEvent: BusEvent = {
      busEventId: Bun.randomUUIDv7(),
      type: "zone.left",
      v: 1,
      t: endAt.getTime(),
      spaceId,
      data: {
        zoneVisitId: Bun.randomUUIDv7(),
        zoneId,
        userId: a,
        enteredAt: t0,
        leftAt: endAt.getTime(),
      },
    };
    await bus.publish(leftEvent);

    await waitFor(async () => {
      const gs = (await db.select().from(schema.gatherings)).filter((g) => g.zoneId === zoneId);
      return gs.length === 1;
    });

    const collabEvent: BusEvent = {
      busEventId: Bun.randomUUIDv7(),
      type: "collab.contributed",
      v: 1,
      t: t0 + 15 * MINUTE_MS,
      spaceId,
      data: {
        collabDocId: Bun.randomUUIDv7(),
        kind: "board",
        userId: a,
        zoneId,
      },
    };
    await bus.publish(collabEvent);

    await waitFor(async () => {
      const ws = (await db.select().from(schema.wallets)).filter((w) => w.userId === a);
      const coin = ws.find((w) => w.currency === "coin");
      return coin?.balance === 16;
    });

    const walletsA = (await db.select().from(schema.wallets)).filter((w) => w.userId === a);
    expect(walletsA.find((w) => w.currency === "coin")?.balance).toBe(16);
    expect(walletsA.find((w) => w.currency === "xp")?.balance).toBe(20);

    await Promise.all([h.stop(), jh.stop()]);
  });
});
