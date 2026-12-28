import { afterAll, beforeAll, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus, randomIds } from "@xom/adapters";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import { SQL } from "bun";
import { notifyEndedMeetups, startMeetupRecaps } from "#src/jobs/meetup-recaps.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_worker_test"}_meetup_recaps`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { meetups, notifications, spaceMembers, spaces, users, zones, zoneVisits } = schema;
const startsAt = new Date("2026-12-12T01:00:00.000Z");
const endsAt = new Date("2026-12-12T02:00:00.000Z");
const secondsAfterEnd = (seconds: number) => new FakeClock(new Date(endsAt.getTime() + seconds * 1000));
const eventBus = new MemoryEventBus();
let db: Db;
let close: () => Promise<void>;

async function adminSql(...statements: string[]) {
  const admin = new SQL(ADMIN, { max: 1 });
  for (const statement of statements) await admin.unsafe(statement);
  await admin.close();
}

beforeAll(async () => {
  await adminSql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`, `CREATE DATABASE ${DB}`);
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  ({ db, close } = createDb(url));
});

afterAll(async () => {
  await close?.();
  await adminSql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
});

function recordingLogger() {
  const errors: string[] = [];
  return { errors, info() {}, warn() {}, error: (message: string) => void errors.push(message) };
}

async function heldMeetup(name: string) {
  const [userId, spaceId, zoneId, meetupId] = Array.from({ length: 4 }, () => Bun.randomUUIDv7()) as [
    string,
    string,
    string,
    string,
  ];
  await db.insert(users).values({ id: userId, handle: name, email: `${name}@ex.vn`, displayName: name });
  await db.transaction(async (tx) => {
    await tx.insert(spaces).values({ id: spaceId, name, templateKey: "team_office", createdBy: userId });
    await tx.insert(spaceMembers).values({ spaceId, userId, role: "owner" });
  });
  await db.insert(zones).values({ id: zoneId, spaceId, zoneKey: "room", name: "Room" });
  await db.insert(meetups).values({
    id: meetupId,
    spaceId,
    zoneId,
    hostId: userId,
    title: name,
    startsAt,
    endsAt,
    reserveZone: true,
  });
  await db.insert(zoneVisits).values({
    spaceId,
    zoneId,
    userId,
    enteredAt: startsAt,
    lastSeenAt: new Date(endsAt.getTime() - 30_000),
  });
  return async () => (await db.select().from(notifications)).filter((row) => row.userId === userId);
}

test("tells the attendees within 30 seconds after the end, once with several workers", async () => {
  const written = await heldMeetup("quick");
  const logger = recordingLogger();
  await notifyEndedMeetups({ db, clock: secondsAfterEnd(-1), ids: randomIds, eventBus }, logger);
  expect(await written()).toEqual([]);

  const workers = [1, 2].map(() =>
    startMeetupRecaps({ db, clock: secondsAfterEnd(10), ids: randomIds, eventBus }, logger, 10),
  );
  for (let i = 0; i < 200 && (await written()).length === 0; i++) await Bun.sleep(10);
  await Bun.sleep(50);
  await Promise.all(workers.map((worker) => worker.stop()));
  expect(await written()).toMatchObject([
    { kind: "recap_ready", payload: { sourceKind: "meetup", title: "quick" } },
  ]);
  expect(logger.errors).toEqual([]);
});

test("leaves events that ended earlier to meetup.ended", async () => {
  const written = await heldMeetup("earlier");
  await notifyEndedMeetups({ db, clock: secondsAfterEnd(61), ids: randomIds, eventBus }, recordingLogger());
  expect(await written()).toEqual([]);
});
