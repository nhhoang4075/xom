import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import {
  FakeClock,
  FakeNotifier,
  MemoryEventBus,
  MemoryPresenceStore,
  MemoryRewardCapStore,
  randomIds,
} from "@xom/adapters";
import { createDb, runMigrations, schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { SQL } from "bun";
import type { WorkerDeps } from "#src/consumer.ts";
import { joinRequestNotifier } from "#src/consumers/join-request-notifier.ts";

const DB = "xom_test_notif_join";
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { notifications, spaceMembers, spaces, userSettings, users } = schema;
const bus = new MemoryEventBus();
const clock = new FakeClock(new Date("2026-12-12T00:00:00.000Z"));
const received: BusEvent[] = [];
let deps: WorkerDeps;
let close: () => Promise<void>;
let observer: Awaited<ReturnType<typeof bus.subscribe>>;
let userNumber = 0;

beforeAll(async () => {
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.unsafe(`CREATE DATABASE ${DB}`);
  await admin.close();
  const url = ADMIN.replace(/\/[^/]*$/, `/${DB}`);
  await runMigrations(url);
  const connection = createDb(url);
  close = connection.close;
  deps = {
    db: connection.db,
    clock,
    eventBus: bus,
    capStore: new MemoryRewardCapStore(clock),
    notifier: new FakeNotifier(),
    presenceStore: new MemoryPresenceStore(),
    ids: randomIds,
    logger: { info() {}, warn() {}, error() {} },
  };
  observer = await bus.subscribe(
    {
      group: "join-request-notifier-test",
      consumer: "observer",
      types: ["notification.created", "notification.push_requested"],
    },
    async (event) => void received.push(event),
  );
});

afterAll(async () => {
  await observer?.stop();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

beforeEach(() => {
  received.length = 0;
});

async function makeUser(label: string): Promise<string> {
  userNumber++;
  const userId = Bun.randomUUIDv7();
  await deps.db.insert(users).values({
    id: userId,
    handle: `${label}_${userNumber}`,
    email: `${label}${userNumber}@ex.vn`,
    displayName: `${label} ${userNumber}`,
  });
  return userId;
}

async function makeSpace(ownerSettings: Record<string, unknown> = {}) {
  const [owner, admin, member] = [await makeUser("owner"), await makeUser("admin"), await makeUser("member")];
  const spaceId = Bun.randomUUIDv7();
  await deps.db.transaction(async (tx) => {
    await tx
      .insert(spaces)
      .values({ id: spaceId, name: "Join test", templateKey: "team_office", createdBy: owner });
    await tx.insert(spaceMembers).values([
      { spaceId, userId: owner, role: "owner", settings: ownerSettings },
      { spaceId, userId: admin, role: "admin" },
      { spaceId, userId: member, role: "member" },
    ]);
  });
  return { spaceId, owner, admin, member };
}

const joinRequested = (spaceId: string, userId: string, joinRequestId = Bun.randomUUIDv7()) => ({
  busEventId: Bun.randomUUIDv7(),
  type: "join.requested" as const,
  v: 1 as const,
  t: clock.now().getTime(),
  spaceId,
  data: { joinRequestId, userId },
});

const joinResolved = (
  spaceId: string,
  userId: string,
  state: "approved" | "rejected" | "cancelled",
  joinRequestId = Bun.randomUUIDv7(),
) => ({
  busEventId: Bun.randomUUIDv7(),
  type: "join.resolved" as const,
  v: 1 as const,
  t: clock.now().getTime(),
  spaceId,
  data: { joinRequestId, userId, state, resolvedBy: null },
});

const rowsOf = async (spaceId: string) =>
  (await deps.db.select().from(notifications)).filter((row) => row.spaceId === spaceId);

describe("join request notifications", () => {
  test("a new request reaches the Owner/Admins once, also when the event is redelivered", async () => {
    const s = await makeSpace();
    const asker = await makeUser("asker");
    const event = joinRequested(s.spaceId, asker);
    await joinRequestNotifier.handle(event, deps);
    await joinRequestNotifier.handle({ ...event, busEventId: Bun.randomUUIDv7() }, deps);
    const rows = await rowsOf(s.spaceId);
    expect(rows.map((row) => row.userId).toSorted()).toEqual([s.owner, s.admin].toSorted());
    for (const row of rows) {
      expect(row.kind).toBe("join.requested");
      expect(row.payload).toEqual({
        joinRequestId: event.data.joinRequestId,
        actorId: asker,
        spaceId: s.spaceId,
      });
    }
  });

  test("the requester hears approved and rejected, and nothing about cancelled", async () => {
    const s = await makeSpace();
    const asker = await makeUser("asker");
    const approved = joinResolved(s.spaceId, asker, "approved");
    const rejected = joinResolved(s.spaceId, asker, "rejected");
    await joinRequestNotifier.handle(approved, deps);
    await joinRequestNotifier.handle(approved, deps);
    await joinRequestNotifier.handle(rejected, deps);
    await joinRequestNotifier.handle(joinResolved(s.spaceId, asker, "cancelled"), deps);
    const rows = await rowsOf(s.spaceId);
    expect(rows.map((row) => [row.userId, row.kind, row.payload.state]).toSorted()).toEqual([
      [asker, "join.resolved", "approved"],
      [asker, "join.resolved", "rejected"],
    ]);
  });

  test("a muted xóm is silent and a push-only setting asks for a push without a row", async () => {
    const s = await makeSpace({ muteSpace: true });
    await deps.db.insert(userSettings).values({
      userId: s.admin,
      settings: { notifications: { "join.requested": { in_app: false, push: true } } },
    });
    const event = joinRequested(s.spaceId, await makeUser("asker"));
    await joinRequestNotifier.handle(event, deps);
    const pushes = () => received.filter((item) => item.type === "notification.push_requested");
    const end = Date.now() + 2000;
    while (pushes().length === 0 && Date.now() < end) await Bun.sleep(2);
    expect(await rowsOf(s.spaceId)).toHaveLength(0);
    expect(pushes().map((item) => item.data)).toMatchObject([
      {
        userId: s.admin,
        kind: "join.requested",
        pushDeliveryId: `join.requested:${event.data.joinRequestId}:pending:${s.admin}`,
      },
    ]);
  });
});
