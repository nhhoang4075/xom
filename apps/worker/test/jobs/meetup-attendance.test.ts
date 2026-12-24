import { afterAll, beforeAll, expect, test } from "bun:test";
import { FakeClock, MemoryEventBus } from "@xom/adapters";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { SQL } from "bun";
import { countEndedMeetups, startMeetupAttendance } from "#src/jobs/meetup-attendance.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_worker_test"}_meetup_attendance`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { meetupAttendance, meetupRsvps, meetups, spaceMembers, spaces, users, zones, zoneVisits } = schema;
const startsAt = new Date("2026-12-12T01:00:00.000Z");
const endsAt = new Date("2026-12-12T02:00:00.000Z");
const clock = new FakeClock(new Date("2026-12-12T02:01:00.000Z"));
const eventBus = new MemoryEventBus();
const published: BusEvent[] = [];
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
  await eventBus.subscribe({ group: "test", consumer: "test" }, async (event) => void published.push(event));
});

afterAll(async () => {
  await close?.();
  await adminSql(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
});

function recordingLogger() {
  const errors: string[] = [];
  return { errors, info() {}, warn() {}, error: (message: string) => void errors.push(message) };
}

async function endedMeetup(name: string, { reserveZone = true } = {}) {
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
    reserveZone,
  });
  await db.insert(meetupRsvps).values({ meetupId, userId, answer: "yes" });
  await db
    .insert(zoneVisits)
    .values({ spaceId, zoneId, userId, enteredAt: startsAt, lastSeenAt: endsAt, leftAt: endsAt });
  const saved = async () =>
    (await db.select().from(meetupAttendance)).filter((row) => row.meetupId === meetupId);
  const ended = () =>
    published.filter((event) => event.type === "meetup.ended" && event.data.meetupId === meetupId);
  return { meetupId, spaceId, zoneId, userId, saved, ended };
}

async function until(done: () => Promise<boolean> | boolean) {
  for (let i = 0; i < 200; i++) {
    if (await done()) return;
    await Bun.sleep(10);
  }
  throw new Error("Timed out");
}

test("records an ended event at startup, once with several workers", async () => {
  const meetup = await endedMeetup("startup");
  const logger = recordingLogger();
  const workers = [1, 2].map(() => startMeetupAttendance({ db, clock, eventBus }, logger, 10));
  await until(async () => (await meetup.saved()).length > 0);
  await Bun.sleep(50);
  await Promise.all(workers.map((worker) => worker.stop()));
  expect(await meetup.saved()).toMatchObject([{ onTime: true, presentSeconds: 3600 }]);
  expect(meetup.ended()).toEqual([
    {
      busEventId: expect.any(String),
      type: "meetup.ended",
      v: 1,
      t: clock.now().getTime(),
      spaceId: meetup.spaceId,
      data: {
        meetupId: meetup.meetupId,
        hostId: meetup.userId,
        zoneId: meetup.zoneId,
        startsAt: startsAt.getTime(),
        endsAt: endsAt.getTime(),
      },
    },
  ]);
  expect(logger.errors).toEqual([]);
});

test("one failing event does not stop the others and is retried", async () => {
  const broken = await endedMeetup("broken");
  const healthy = await endedMeetup("healthy");
  await db.$client.unsafe(`ALTER TABLE meetup_attendance ADD CONSTRAINT refuse_one
    CHECK (meetup_id <> '${broken.meetupId}')`);
  const logger = recordingLogger();
  await countEndedMeetups({ db, clock, eventBus }, logger);
  expect(logger.errors).toEqual(["Ended meetup failed and will be retried"]);
  expect(await healthy.saved()).toHaveLength(1);
  await until(() => healthy.ended().length === 1);
  expect(broken.ended()).toEqual([]);
  await db.$client.unsafe("ALTER TABLE meetup_attendance DROP CONSTRAINT refuse_one");
  await countEndedMeetups({ db, clock, eventBus }, logger);
  expect(await broken.saved()).toHaveLength(1);
  await until(() => broken.ended().length === 1);
});

test("an event without a zone reservation ends without attendance", async () => {
  const meetup = await endedMeetup("unreserved", { reserveZone: false });
  await countEndedMeetups({ db, clock, eventBus }, recordingLogger());
  await until(() => meetup.ended().length === 1);
  expect(await meetup.saved()).toEqual([]);
});

test("keeps polling after the ended events cannot be loaded", async () => {
  const meetup = await endedMeetup("reload");
  const logger = recordingLogger();
  let loads = 0;
  const deps = {
    clock,
    eventBus,
    get db() {
      if (++loads === 1) throw new Error("PostgreSQL unavailable");
      return db;
    },
  };
  const worker = startMeetupAttendance(deps, logger, 10);
  await until(async () => (await meetup.saved()).length > 0);
  await worker.stop();
  expect(logger.errors).toEqual(["Could not load ended meetups"]);
});
