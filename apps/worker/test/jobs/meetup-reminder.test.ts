import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import {
  FakeClock,
  FakeNotifier,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRewardCapStore,
  randomIds,
} from "@xom/adapters";
import type { EventBusPublishOptions } from "@xom/core/ports/event-bus";
import type { JobHandler, JobOptions, JobQueue } from "@xom/core/ports/job-queue";
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { SQL } from "bun";
import type { BusEventOf, WorkerDeps } from "#src/consumer.ts";
import { meetupReminderScheduler } from "#src/consumers/meetup-reminder-scheduler.ts";
import { startMeetupReminders } from "#src/jobs/meetup-reminder.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_worker_test"}_meetup_reminder`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { meetupRsvps, meetups, notifications, spaceBans, spaceMembers, spaces, userSettings, users, zones } =
  schema;
const M = 60_000;
const START = Date.parse("2026-12-24T03:00:00.000Z");

class DelayedJobQueue implements JobQueue {
  jobs = new Map<string, { data: unknown; dueAt: number }>();
  handler: JobHandler | null = null;

  async enqueue(_queue: string, data: unknown, options: JobOptions = {}): Promise<void> {
    if (!this.jobs.has(options.jobId!))
      this.jobs.set(options.jobId!, { data, dueAt: clock.now().getTime() + (options.delayMs ?? 0) });
  }

  async remove(_queue: string, jobId: string): Promise<void> {
    this.jobs.delete(jobId);
  }

  async process(_queue: string, handler: JobHandler) {
    this.handler = handler;
    return { stop: async () => {} };
  }

  async runDue(): Promise<void> {
    for (const [id, job] of [...this.jobs]) {
      if (job.dueAt > clock.now().getTime()) continue;
      await this.handler!(job.data, { id, attempt: 1 });
      this.jobs.delete(id);
    }
  }
}

const clock = new FakeClock(new Date(START - 60 * M));
let published: BusEvent[] = [];
let publishedKeys = new Set<string>();
let failPublish = false;
class RecordingBus extends MemoryEventBus {
  override async publish(event: BusEvent, options?: EventBusPublishOptions): Promise<void> {
    if (failPublish && event.type === "meetup.reminded") throw new Error("bus down");
    const key = options?.deduplicate ? (options.deduplicationKey ?? event.busEventId) : event.busEventId;
    if (publishedKeys.has(key)) return;
    publishedKeys.add(key);
    published.push(event);
  }
}
const logger = { info() {}, warn() {}, error() {} };
let deps: WorkerDeps & { jobQueue: DelayedJobQueue };
let close: () => Promise<void>;
let userNumber = 0;

const admin = async (sql: string) => {
  const client = new SQL(ADMIN, { max: 1 });
  await client.unsafe(sql);
  await client.close();
};

beforeAll(async () => {
  await admin(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin(`CREATE DATABASE ${DB}`);
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const connection = createDb(url);
  close = connection.close;
  deps = {
    db: connection.db,
    clock,
    eventBus: new RecordingBus(),
    jobQueue: new DelayedJobQueue(),
    capStore: new MemoryRewardCapStore(clock),
    notifier: new FakeNotifier(),
    presenceStore: new MemoryPresenceStore(clock),
    ids: randomIds,
    logger,
  };
});

afterAll(async () => {
  await close?.();
  await admin(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
});

beforeEach(async () => {
  published = [];
  publishedKeys = new Set();
  failPublish = false;
  clock.set(new Date(START - 60 * M));
  deps.jobQueue = new DelayedJobQueue();
  await deps.db.delete(meetups);
  await deps.db.delete(notifications);
});

async function makeUser(label: string): Promise<string> {
  const id = Bun.randomUUIDv7();
  const handle = `${label}_${++userNumber}`;
  await deps.db.insert(users).values({ id, email: `${handle}@ex.vn`, handle, displayName: label });
  return id;
}

async function setup(visibility: "members" | "invited" = "members") {
  const host = await makeUser("host");
  const spaceId = Bun.randomUUIDv7();
  await deps.db.transaction(async (tx) => {
    await tx.insert(spaces).values({ id: spaceId, name: "Xóm", templateKey: "team_office", createdBy: host });
    await tx.insert(spaceMembers).values({ spaceId, userId: host, role: "owner" });
  });
  const zoneId = Bun.randomUUIDv7();
  await deps.db.insert(zones).values({ id: zoneId, spaceId, zoneKey: "stage", name: "Sân khấu" });
  const meetupId = Bun.randomUUIDv7();
  await deps.db.insert(meetups).values({
    id: meetupId,
    spaceId,
    zoneId,
    hostId: host,
    title: "Workshop Git",
    visibility,
    startsAt: new Date(START),
    endsAt: new Date(START + 60 * M),
    createdAt: clock.now(),
    updatedAt: clock.now(),
  });
  const attend = async (
    label: string,
    answer: "yes" | "maybe" | "no" | null,
    options: { invited?: boolean; member?: boolean; muteSpace?: boolean; channels?: object } = {},
  ) => {
    const userId = await makeUser(label);
    if (options.member !== false)
      await deps.db
        .insert(spaceMembers)
        .values({ spaceId, userId, role: "member", settings: { muteSpace: options.muteSpace ?? false } });
    if (options.channels)
      await deps.db
        .insert(userSettings)
        .values({ userId, settings: { notifications: { meetup_starting: options.channels } } });
    await deps.db.insert(meetupRsvps).values({ meetupId, userId, answer, invited: options.invited ?? false });
    return userId;
  };
  const emit = (type: "meetup.created" | "meetup.updated" | "meetup.cancelled") =>
    meetupReminderScheduler.handle(
      { type, spaceId, data: { meetupId } } as unknown as BusEventOf<"meetup.created">,
      deps,
    );
  const update = (values: Partial<typeof meetups.$inferInsert>) =>
    deps.db.update(meetups).set({ updatedAt: clock.now(), ...values });
  return { spaceId, zoneId, meetupId, attend, emit, update };
}

const start = () => startMeetupReminders(deps.jobQueue, deps, logger);
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
const notified = async () => (await deps.db.select().from(notifications)).map((row) => row.userId).sort();
const at = async (time: number) => {
  clock.set(new Date(time));
  await deps.jobQueue.runDue();
};

test("reminds yes, maybe and unanswered invitees exactly 10 minutes before", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes");
  const maybe = await s.attend("maybe", "maybe");
  const invitee = await s.attend("invitee", null, { invited: true });
  await s.attend("no", "no", { invited: true });
  await s.attend("left", "yes", { member: false });
  const banned = await s.attend("banned", "yes");
  await deps.db.insert(spaceBans).values({ spaceId: s.spaceId, userId: banned, bannedBy: yes });
  const handle = await start();
  await s.emit("meetup.created");
  await at(START - 10 * M - 1);
  expect(await notified()).toEqual([]);
  await at(START - 10 * M);
  const expected = [yes, maybe, invitee].sort();
  expect(await notified()).toEqual(expected);
  const row = (await deps.db.select().from(notifications)).find((item) => item.userId === yes);
  expect(row).toMatchObject({
    kind: "meetup_starting",
    spaceId: s.spaceId,
    dedupeKey: `meetup_starting:${s.meetupId}:${START}:${yes}`,
    payload: {
      meetupId: s.meetupId,
      spaceId: s.spaceId,
      title: "Workshop Git",
      zoneId: s.zoneId,
      zoneName: "Sân khấu",
      startsAt: START,
      endsAt: START + 60 * M,
      answer: "yes",
    },
  });
  const reminded = published.filter((event) => event.type === "meetup.reminded");
  expect(reminded).toHaveLength(1);
  expect((reminded[0]!.data as { userIds: string[] }).userIds.sort()).toEqual(expected);
  await handle.stop();
});

test("muteSpace keeps only people who answered yes", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes", { muteSpace: true });
  await s.attend("maybe", "maybe", { muteSpace: true });
  await s.attend("invitee", null, { invited: true, muteSpace: true });
  const handle = await start();
  await s.emit("meetup.created");
  await at(START - 10 * M);
  expect(await notified()).toEqual([yes]);
  await handle.stop();
});

test("in-app off and push on sends a push only; both off sends nothing", async () => {
  const s = await setup();
  const pushOnly = await s.attend("push", "yes", { channels: { in_app: false, push: true, email: false } });
  await s.attend("none", "yes", { channels: { in_app: false, push: false, email: false } });
  const handle = await start();
  await s.emit("meetup.created");
  await at(START - 10 * M);
  expect(await notified()).toEqual([]);
  expect(published.map((event) => [event.type, (event.data as { userId?: string }).userId])).toEqual([
    ["notification.push_requested", pushOnly],
  ]);
  await handle.stop();
});

test("an invited-only event skips people whose invitation was withdrawn", async () => {
  const s = await setup("invited");
  await s.attend("dropped", "yes", { invited: false });
  const invitee = await s.attend("invitee", "yes", { invited: true });
  const handle = await start();
  await s.emit("meetup.created");
  await at(START - 10 * M);
  expect(await notified()).toEqual([invitee]);
  await handle.stop();
});

test("a rescheduled event reminds at the new time only", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes");
  const handle = await start();
  await s.emit("meetup.created");
  await s.update({ startsAt: new Date(START + 30 * M), endsAt: new Date(START + 60 * M) });
  await s.emit("meetup.updated");
  await at(START - 10 * M);
  expect(await notified()).toEqual([]);
  await at(START + 20 * M);
  expect(await notified()).toEqual([yes]);
  await handle.stop();
});

test("cancelling removes the job, and a job that stayed sends nothing", async () => {
  const s = await setup();
  await s.attend("yes", "yes");
  const handle = await start();
  await s.emit("meetup.created");
  await s.update({ cancelledAt: clock.now() });
  await deps.jobQueue.handler!({ meetupId: s.meetupId, startsAt: START }, { id: "stale", attempt: 1 });
  expect(deps.jobQueue.jobs.size).toBe(1);
  await s.emit("meetup.cancelled");
  expect(deps.jobQueue.jobs.size).toBe(0);
  clock.set(new Date(START - 10 * M));
  await deps.jobQueue.handler!({ meetupId: s.meetupId, startsAt: START }, { id: "stale", attempt: 1 });
  expect(await notified()).toEqual([]);
  expect(published).toEqual([]);
  await handle.stop();
});

test("a worker restart and a retry after a failed publish send nothing twice", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes");
  const first = await start();
  await s.emit("meetup.created");
  failPublish = true;
  await expect(at(START - 10 * M)).rejects.toThrow("bus down");
  failPublish = false;
  await deps.jobQueue.runDue();
  await first.stop();
  deps.jobQueue = new DelayedJobQueue();
  const second = await start();
  await settle();
  expect(deps.jobQueue.jobs.size).toBe(1);
  await deps.jobQueue.runDue();
  expect(await notified()).toEqual([yes]);
  expect(published.map((event) => event.type)).toEqual(["notification.created", "meetup.reminded"]);
  await second.stop();
});

test("startup schedules an event whose bus event was lost, with the remaining delay", async () => {
  await setup();
  clock.set(new Date(START - 10 * M - 40_000));
  const handle = await start();
  await settle();
  expect([...deps.jobQueue.jobs.values()].map((job) => job.dueAt)).toEqual([START - 10 * M]);
  await handle.stop();
});

test("a reminder missed during a worker outage is sent once, until the event starts", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes");
  clock.set(new Date(START - 4 * M));
  const handle = await start();
  await settle();
  await deps.jobQueue.runDue();
  expect(await notified()).toEqual([yes]);
  await handle.stop();

  await deps.db.delete(notifications);
  deps.jobQueue = new DelayedJobQueue();
  clock.set(new Date(START));
  const late = await start();
  await settle();
  expect(deps.jobQueue.jobs.size).toBe(0);
  await late.stop();
});

test("the recovery scan does not repeat a reminder it already sent", async () => {
  const s = await setup();
  await s.attend("yes", "yes");
  clock.set(new Date(START - 4 * M));
  const handle = await startMeetupReminders(deps.jobQueue, deps, logger, 10);
  await settle();
  expect(deps.jobQueue.jobs.size).toBe(1);
  await deps.jobQueue.runDue();
  await settle();
  expect(deps.jobQueue.jobs.size).toBe(0);
  await handle.stop();
});

test("an event created less than 10 minutes ahead is not scheduled, and nothing is sent after the start", async () => {
  clock.set(new Date(START - 9 * M));
  const s = await setup();
  await s.attend("yes", "yes");
  const handle = await start();
  await s.emit("meetup.created");
  await settle();
  expect(deps.jobQueue.jobs.size).toBe(0);
  clock.set(new Date(START));
  await deps.jobQueue.handler!({ meetupId: s.meetupId, startsAt: START }, { id: "late", attempt: 1 });
  expect(await notified()).toEqual([]);
  await handle.stop();
});

const DAY = 24 * 60 * M;
const daily = {
  rrule: "FREQ=DAILY;COUNT=3",
  seriesEndsAt: new Date(START + 2 * DAY + 60 * M),
  timezone: "Asia/Ho_Chi_Minh",
};

test("a repeating event reminds before every occurrence, once each", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes");
  await s.update(daily);
  const handle = await start();
  await s.emit("meetup.created");
  await s.emit("meetup.updated");
  expect([...deps.jobQueue.jobs.values()].map((job) => job.dueAt)).toEqual(
    [0, 1, 2].map((day) => START + day * DAY - 10 * M),
  );
  for (const day of [0, 1, 2, 3]) await at(START + day * DAY - 10 * M);
  const rows = await deps.db.select().from(notifications);
  expect(rows.map((row) => row.dedupeKey).sort()).toEqual(
    [0, 1, 2].map((day) => `meetup_starting:${s.meetupId}:${START + day * DAY}:${yes}`),
  );
  expect(rows.map((row) => (row.payload as { endsAt: number }).endsAt).sort()).toEqual(
    [0, 1, 2].map((day) => START + day * DAY + 60 * M),
  );
  expect(published.filter((event) => event.type === "meetup.reminded")).toHaveLength(3);
  await handle.stop();
});

test("startup schedules a later occurrence whose job was lost", async () => {
  const s = await setup();
  await s.update(daily);
  clock.set(new Date(START + DAY - 10 * M - 40_000));
  const handle = await start();
  await settle();
  expect([...deps.jobQueue.jobs.values()].map((job) => job.dueAt)).toEqual([START + DAY - 10 * M]);
  await handle.stop();
});

test("cancelling a series removes its jobs, and an occurrence edited away sends nothing", async () => {
  const s = await setup();
  await s.attend("yes", "yes");
  await s.update(daily);
  const handle = await start();
  await s.emit("meetup.created");
  await s.update({ rrule: null, seriesEndsAt: null });
  await at(START + DAY - 10 * M);
  expect(await notified()).toEqual([]);
  await s.update(daily);
  await s.emit("meetup.updated");
  expect(deps.jobQueue.jobs.size).toBe(2);
  await s.update({ cancelledAt: clock.now() });
  await s.emit("meetup.cancelled");
  expect(deps.jobQueue.jobs.size).toBe(0);
  await handle.stop();
});

test("an occurrence changed on its own is reminded at its new time, title and room; a cancelled one is not", async () => {
  const s = await setup();
  await s.attend("yes", "yes");
  await s.update(daily);
  const handle = await start();
  await s.emit("meetup.created");
  const moved = START + DAY + 180 * M;
  await s.update({
    exceptions: [
      {
        occurrence: "2026-12-25",
        title: "Workshop riêng",
        zoneId: null,
        reserveZone: false,
        startsAt: moved,
        endsAt: moved + 30 * M,
      },
      { occurrence: "2026-12-26", cancelledAt: START },
    ],
  });
  await s.emit("meetup.updated");
  for (const time of [START, START + DAY, moved, START + 2 * DAY]) await at(time - 10 * M);
  const rows = await deps.db.select().from(notifications);
  const sent = rows.map((row) => row.payload as { title: string; startsAt: number; zoneName: string | null });
  expect(
    sent
      .sort((a, b) => a.startsAt - b.startsAt)
      .map(({ title, startsAt, zoneName }) => [title, startsAt, zoneName]),
  ).toEqual([
    ["Workshop Git", START, "Sân khấu"],
    ["Workshop riêng", moved, null],
  ]);
  await handle.stop();
});

test("startup schedules an occurrence moved before the start of its series", async () => {
  const s = await setup();
  const moved = START - 40 * M;
  await s.update({
    ...daily,
    seriesStartsAt: new Date(moved),
    exceptions: [{ occurrence: "2026-12-24", startsAt: moved, endsAt: moved + 30 * M }],
  });
  clock.set(new Date(moved - 10 * M - 30_000));
  const handle = await start();
  await settle();
  expect([...deps.jobQueue.jobs.values()].map((job) => job.dueAt)).toEqual([moved - 10 * M]);
  await handle.stop();
});

test("a title edit after the reminder time does not stop the recovery, a late reschedule does", async () => {
  const s = await setup();
  const yes = await s.attend("yes", "yes");
  clock.set(new Date(START - 5 * M));
  await s.update({ title: "Workshop Git nâng cao" });
  const handle = await start();
  await settle();
  await deps.jobQueue.runDue();
  expect(await notified()).toEqual([yes]);
  await handle.stop();

  await deps.db.delete(notifications);
  deps.jobQueue = new DelayedJobQueue();
  await s.update({ startsAt: new Date(START + M), timeSetAt: clock.now() });
  const late = await start();
  await settle();
  expect(deps.jobQueue.jobs.size).toBe(0);
  await late.stop();
});

test("a cancellation that commits while the reminder job runs sends nothing", async () => {
  const s = await setup();
  await s.attend("yes", "yes");
  clock.set(new Date(START - 10 * M));
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  let cancelled = () => {};
  const writing = new Promise<void>((resolve) => {
    cancelled = resolve;
  });
  const cancel = deps.db.transaction(async (tx) => {
    await tx.update(meetups).set({ cancelledAt: clock.now() });
    cancelled();
    await held;
  });
  await writing;
  const handle = await start();
  await settle();
  const running = deps.jobQueue.runDue();
  await settle();
  release();
  await Promise.all([cancel, running]);
  expect(await notified()).toEqual([]);
  await handle.stop();
});
