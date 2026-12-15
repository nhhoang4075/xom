import { expect, test } from "bun:test";
import { createConnection, createServer } from "node:net";
import { RedisEventBus, SharedRedis } from "@xom/adapters";
import { MINUTE_MS } from "@xom/core/rules";
import { createDb, runMigrations, schema } from "@xom/db";
import { BUS_STREAM, type BusEvent, parseStreamFields } from "@xom/protocol/bus";
import { SQL } from "bun";
import { WORKER_GROUP } from "#src/consumer.ts";

const ADMIN_URL = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const REDIS_URL = process.env.TEST_REDIS_URL;

async function eventually(condition: () => boolean | Promise<boolean>, description: string) {
  const deadline = performance.now() + 15_000;
  while (performance.now() < deadline) {
    if (await condition()) return;
    await Bun.sleep(25);
  }
  throw new Error(`Timed out waiting for ${description}`);
}

test.skipIf(!REDIS_URL)(
  "worker leaves buffered rewards untouched until the latest migration commits",
  async () => {
    if (!REDIS_URL) throw new Error("TEST_REDIS_URL is not set");
    const id = Bun.randomUUIDv7();
    const databaseName = `xom_worker_readiness_${id.slice(-12)}`;
    const databaseUrl = new URL(ADMIN_URL);
    databaseUrl.pathname = `/${databaseName}`;
    const admin = new SQL(ADMIN_URL, { max: 1 });
    const { db, client, close } = createDb(databaseUrl.toString(), { max: 1 });

    const redisPrefix = `test:worker-readiness:${id}:`;
    const redisUrl = new URL(REDIS_URL);
    redisUrl.searchParams.set("keyPrefix", redisPrefix);
    const scopedRedis = new SharedRedis(redisUrl.toString());
    const cleanupRedis = new SharedRedis(REDIS_URL);
    const bus = new RedisEventBus(scopedRedis);

    const postgresProxy = createServer((connection) => {
      const upstream = createConnection({
        host: databaseUrl.hostname,
        port: Number(databaseUrl.port || 5432),
      });
      connection.on("error", () => upstream.destroy());
      connection.on("close", () => upstream.destroy());
      upstream.on("error", () => connection.destroy());
      upstream.on("close", () => connection.destroy());
      connection.pipe(upstream).pipe(connection);
    });

    try {
      await admin.unsafe(`CREATE DATABASE ${databaseName}`);
      await runMigrations(databaseUrl.toString());
      const [migration] = await client<{ hash: string; created_at: string }[]>`
      DELETE FROM drizzle.__drizzle_migrations
      WHERE id = (SELECT id FROM drizzle.__drizzle_migrations ORDER BY created_at DESC LIMIT 1)
      RETURNING hash, created_at::text`;
      if (!migration) throw new Error("Committed migration was not found");

      const userId = Bun.randomUUIDv7();
      const spaceId = Bun.randomUUIDv7();
      const focusSessionId = Bun.randomUUIDv7();
      const endedAt = new Date();
      endedAt.setUTCDate(endedAt.getUTCDate() - 1);
      endedAt.setUTCHours(12, 0, 0, 0);
      const startedAt = new Date(endedAt.getTime() - 25 * MINUTE_MS);
      await db.transaction(async (tx) => {
        await tx.insert(schema.users).values({
          id: userId,
          handle: "worker_readiness",
          email: "worker_readiness@ex.vn",
          displayName: "Worker Readiness",
          createdAt: new Date(startedAt.getTime() - 10 * 24 * 60 * MINUTE_MS),
        });
        await tx.insert(schema.userSettings).values({ userId, settings: { timeZone: "UTC" } });
        await tx.insert(schema.spaces).values({
          id: spaceId,
          name: "Worker Readiness",
          templateKey: "team_office",
          createdBy: userId,
        });
        await tx.insert(schema.spaceMembers).values({ spaceId, userId, role: "owner" });
        await tx.insert(schema.focusSessions).values({
          id: focusSessionId,
          userId,
          spaceId,
          rhythm: "free",
          startedAt,
          lastConfirmedAt: startedAt,
          endedAt,
          endReason: "stopped",
          focusedSeconds: 25 * 60,
        });
      });

      const busEvent: BusEvent = {
        busEventId: focusSessionId,
        type: "focus.ended",
        v: 1,
        t: endedAt.getTime(),
        spaceId,
        data: {
          focusSessionId,
          userId,
          rhythm: "free",
          startedAt: startedAt.getTime(),
          endedAt: endedAt.getTime(),
          focusedMinutes: 25,
          reason: "stopped",
        },
      };
      const redis = scopedRedis.client;
      await bus.publish(busEvent);
      await redis.xgroup("CREATE", BUS_STREAM, WORKER_GROUP, "0");
      const [entry] = await redis.xrange(BUS_STREAM, "-", "+");
      if (!entry) throw new Error("The focus BusEvent was not added to the stream");
      const [focusEntryId] = entry;

      const expectNoAttempts = async () => {
        expect(await redis.xinfo("CONSUMERS", BUS_STREAM, WORKER_GROUP)).toEqual([]);
        expect(await redis.xlen(BUS_STREAM)).toBe(1);
        expect(await redis.xlen(`${BUS_STREAM}:dead`)).toBe(0);
        expect(await db.select().from(schema.ledgerEntries)).toEqual([]);
      };

      const reservation = Bun.listen({
        hostname: "127.0.0.1",
        port: 0,
        socket: { data() {} },
      });
      const port = reservation.port;
      reservation.stop(true);
      const workerDatabaseUrl = new URL(databaseUrl);
      workerDatabaseUrl.hostname = "127.0.0.1";
      workerDatabaseUrl.port = String(port);

      const worker = Bun.spawn([process.execPath, "src/main.ts"], {
        cwd: Bun.fileURLToPath(new URL("../", import.meta.url)),
        env: {
          ...process.env,
          APP_ENV: "test",
          DATABASE_URL: workerDatabaseUrl.toString(),
          EVENT_BUS: "redis",
          REDIS_URL: redisUrl.toString(),
          JOB_QUEUE: "memory",
          OBJECT_STORE: "disk",
          OBJECT_STORE_SECRET: "readiness-test-only",
        },
        stdout: "pipe",
        stderr: "pipe",
      });
      let output = "";
      const streams = [worker.stdout, worker.stderr].map((stream) =>
        stream.pipeThrough(new TextDecoderStream()).pipeTo(
          new WritableStream<string>({
            write(chunk) {
              output += chunk;
            },
          }),
        ),
      );

      try {
        await eventually(() => {
          if (worker.exitCode !== null)
            throw new Error(`Worker exited before the schema was ready: ${output}`);
          return output.includes("Database unavailable while checking migrations");
        }, "the worker to encounter a Postgres connection failure");
        await expectNoAttempts();

        await new Promise<void>((resolve) => postgresProxy.listen(port, "127.0.0.1", resolve));
        await eventually(async () => {
          if (worker.exitCode !== null) throw new Error(`Worker exited before Postgres recovered: ${output}`);
          const [row] = await admin<{ checked: boolean }[]>`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = ${databaseName} AND state = 'idle'
              AND query ~ '^[[:space:]]*SELECT EXISTS' AND query LIKE '%__drizzle_migrations%'
          ) AS checked`;
          return row?.checked === true;
        }, "the worker to check the migration after Postgres reconnects");
        await expectNoAttempts();

        await client`INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES (${migration.hash}, ${migration.created_at})`;
        await eventually(async () => {
          const rows = await redis.xrange(BUS_STREAM, "-", "+");
          if (!rows.some(([, fields]) => fields[1] === "reward.granted")) return false;
          const pending = await redis.xpending(BUS_STREAM, WORKER_GROUP, focusEntryId, focusEntryId, 1);
          return Array.isArray(pending) && pending.length === 0;
        }, "the worker to process and acknowledge the buffered reward");

        const rows = await redis.xrange(BUS_STREAM, "-", "+");
        const busEvents = rows.map(([, fields]) => parseStreamFields({ payload: fields[3] ?? "" }));
        expect(busEvents.filter((busEvent) => busEvent?.type === "reward.granted")).toEqual([
          expect.objectContaining({
            data: {
              userId,
              reason: "focus",
              coins: 4,
              xp: 5,
              fundCoins: 1,
              sourceBusEventId: focusSessionId,
            },
          }),
        ]);
        expect(await db.select().from(schema.ledgerEntries)).toHaveLength(3);
        expect(await redis.xlen(`${BUS_STREAM}:dead`)).toBe(0);
      } finally {
        if (worker.exitCode === null) worker.kill("SIGKILL");
        await worker.exited;
        await Promise.all(streams);
      }
    } finally {
      postgresProxy.close();
      await close();
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
        let cursor = "0";
        do {
          const [next, keys] = await cleanupRedis.client.scan(cursor, "MATCH", `${redisPrefix}*`);
          if (keys.length > 0) await cleanupRedis.client.del(...keys);
          cursor = next;
        } while (cursor !== "0");
      } finally {
        await Promise.all([admin.close(), scopedRedis.close(), cleanupRedis.close()]);
      }
    }
  },
  50_000,
);
