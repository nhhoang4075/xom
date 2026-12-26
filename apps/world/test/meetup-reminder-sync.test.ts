import { afterAll, beforeAll, expect, test } from "bun:test";
import type { MeetupException } from "@xom/core/rules";
import { createDb, type Db, runMigrations, schema } from "@xom/db";
import type { ServerMessage } from "@xom/protocol";
import type { BusEvent } from "@xom/protocol/bus";
import { SQL } from "bun";
import { eq } from "drizzle-orm";
import type { Conn } from "#src/connection.ts";
import { createMeetupReminderSync } from "#src/meetup-reminder-sync.ts";
import type { SpaceRuntimes } from "#src/space-registry.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_world_test"}_meetup_reminder`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const M = 60_000;
const NOW = Date.parse("2026-12-24T02:00:00.000Z");
const { meetups, spaceMembers, spaces, users } = schema;
let db: Db;
let close: () => Promise<void>;
const userId = Bun.randomUUIDv7();
const spaceId = Bun.randomUUIDv7();
const meetupId = Bun.randomUUIDv7();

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
  ({ db, close } = createDb(url));
  await db.insert(users).values({ id: userId, email: "an@ex.vn", handle: "an_reminder", displayName: "An" });
  await db.transaction(async (tx) => {
    await tx
      .insert(spaces)
      .values({ id: spaceId, name: "Xóm", templateKey: "team_office", createdBy: userId });
    await tx.insert(spaceMembers).values({ spaceId, userId, role: "owner" });
  });
  await db.insert(meetups).values({
    id: meetupId,
    spaceId,
    hostId: userId,
    title: "Workshop Git",
    startsAt: new Date(NOW + 10 * M),
    endsAt: new Date(NOW + 70 * M),
  });
});

afterAll(async () => {
  await close?.();
  await admin(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
});

function setup() {
  const conn = (user: string, state = "joined") => ({ userId: user, state, closing: false }) as Conn;
  const mine = conn(userId);
  const runtime = {
    conns: new Map([
      ["mine", mine],
      ["other", conn(Bun.randomUUIDv7())],
      ["closed", conn(userId, "closed")],
    ]),
  };
  const messages: ServerMessage[] = [];
  const sent: Conn[] = [];
  const handle = createMeetupReminderSync({
    db,
    runtimes: { existing: async () => runtime } as unknown as Pick<SpaceRuntimes, "existing">,
    now: () => NOW,
    encode: (message) => {
      messages.push(message);
      return new Uint8Array([1]);
    },
    sendBytes: (target) => sent.push(target),
  });
  return { handle, messages, sent, mine };
}

const reminded = (t = NOW): Extract<BusEvent, { type: "meetup.reminded" }> => ({
  busEventId: Bun.randomUUIDv7(),
  type: "meetup.reminded",
  v: 1,
  t,
  spaceId,
  data: { meetupId, userIds: [userId] },
});

test("sends meetup:starting once, only to joined tabs of the listed users", async () => {
  const s = setup();
  const event = reminded();
  await s.handle(event);
  await s.handle(event);
  expect(s.sent).toEqual([s.mine]);
  expect(s.messages).toEqual([
    {
      type: "meetup:starting",
      meetup: {
        meetupId,
        title: "Workshop Git",
        zoneId: null,
        hostId: userId,
        startsAt: NOW + 10 * M,
        endsAt: NOW + 70 * M,
      },
      t: NOW,
    },
  ]);
});

test("sends the times of the occurrence that is about to start", async () => {
  const day = 24 * 60 * M;
  const first = { startsAt: new Date(NOW + 10 * M - day), endsAt: new Date(NOW + 70 * M - day) };
  await db
    .update(meetups)
    .set({ ...first, rrule: "FREQ=DAILY;COUNT=3", seriesEndsAt: new Date(NOW + 70 * M + day) })
    .where(eq(meetups.id, meetupId));
  const s = setup();
  await s.handle(reminded());
  expect(s.messages).toMatchObject([{ meetup: { startsAt: NOW + 10 * M, endsAt: NOW + 70 * M } }]);
  const change = (exception: Omit<MeetupException, "occurrence">) =>
    db
      .update(meetups)
      .set({ exceptions: [{ occurrence: "2026-12-24", ...exception }] })
      .where(eq(meetups.id, meetupId));
  await change({ title: "Riêng", zoneId: null, reserveZone: false });
  const edited = setup();
  await edited.handle(reminded());
  expect(edited.messages).toMatchObject([{ meetup: { title: "Riêng", zoneId: null } }]);
  await change({ cancelledAt: NOW });
  const cancelled = setup();
  await cancelled.handle(reminded());
  expect(cancelled.sent).toEqual([]);
  await db
    .update(meetups)
    .set({
      exceptions: [],
      endsAt: new Date(NOW + 70 * M),
      rrule: null,
      seriesEndsAt: null,
      startsAt: new Date(NOW + 10 * M),
    })
    .where(eq(meetups.id, meetupId));
});

test("ignores replayed events and events that were moved or cancelled", async () => {
  const s = setup();
  await s.handle(reminded(NOW - 61_000));
  await db
    .update(meetups)
    .set({ startsAt: new Date(NOW + 30 * M) })
    .where(eq(meetups.id, meetupId));
  await s.handle(reminded());
  await db
    .update(meetups)
    .set({ startsAt: new Date(NOW + 10 * M), cancelledAt: new Date(NOW) })
    .where(eq(meetups.id, meetupId));
  await s.handle(reminded());
  expect(s.sent).toEqual([]);
});
