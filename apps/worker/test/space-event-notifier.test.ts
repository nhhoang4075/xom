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
import { spaceEventNotifier } from "#src/consumers/space-event-notifier.ts";

const DB = "xom_test_notif_space";
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { notifications, questParticipants, quests, spaceMembers, spaces, userSettings, users } = schema;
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
    { group: "space-event-notifier-test", consumer: "observer", types: ["notification.created"] },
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

async function makeUser(label: string, createdAt = new Date("2026-11-01T00:00:00.000Z")): Promise<string> {
  userNumber++;
  const userId = Bun.randomUUIDv7();
  await deps.db.insert(users).values({
    id: userId,
    handle: `${label}_${userNumber}`,
    email: `${label}${userNumber}@ex.vn`,
    displayName: `${label} ${userNumber}`,
    createdAt,
  });
  return userId;
}

async function makeSpace(
  userIds: readonly string[],
  roles: Record<string, "owner" | "admin" | "member" | "guest"> = {},
  memberSettings: Record<string, Record<string, unknown>> = {},
) {
  const [firstUser, ...otherUsers] = userIds;
  if (!firstUser) throw new Error("space needs an owner");
  const ownerId = roles[firstUser] === "owner" || roles[firstUser] === undefined ? firstUser : undefined;
  if (!ownerId) throw new Error("the first space member must be the owner");
  const spaceId = Bun.randomUUIDv7();
  const createdAt = new Date("2026-12-01T00:00:00.000Z");
  await deps.db.transaction(async (tx) => {
    await tx.insert(spaces).values({
      id: spaceId,
      name: "Notification test",
      templateKey: "team_office",
      createdBy: ownerId,
      createdAt,
    });
    await tx.insert(spaceMembers).values(
      userIds.map((userId) => ({
        spaceId,
        userId,
        role: roles[userId] ?? (userId === ownerId ? "owner" : "member"),
        settings: memberSettings[userId] ?? {},
        createdAt,
      })),
    );
  });
  return { spaceId, ownerId, memberIds: otherUsers };
}

async function turnOffNotification(userId: string, kind: string) {
  await deps.db.insert(userSettings).values({
    userId,
    settings: { notifications: { [kind]: { in_app: false } } },
  });
}

function event<T extends BusEvent["type"]>(
  type: T,
  spaceId: string | null,
  data: Extract<BusEvent, { type: T }>["data"],
): Extract<BusEvent, { type: T }> {
  return {
    busEventId: Bun.randomUUIDv7(),
    type,
    v: 1,
    t: clock.now().getTime(),
    spaceId,
    data,
  } as Extract<BusEvent, { type: T }>;
}

async function until(predicate: () => boolean) {
  const end = Date.now() + 2000;
  while (!predicate()) {
    if (Date.now() > end) throw new Error("notification event timed out");
    await Bun.sleep(2);
  }
}

async function rowsFor(eventId: string) {
  const rows = await deps.db.select().from(notifications);
  return rows.filter((row) => row.dedupeKey?.includes(eventId));
}

describe("space event notifications", () => {
  test("member joins notify opted-in owners and admins once", async () => {
    const owner = await makeUser("owner");
    const admin = await makeUser("admin");
    const mutedAdmin = await makeUser("muted_admin");
    const disabledAdmin = await makeUser("disabled_admin");
    const joiningMember = await makeUser("joining");
    const regularMember = await makeUser("regular");
    const space = await makeSpace(
      [owner, admin, mutedAdmin, disabledAdmin, joiningMember, regularMember],
      { [admin]: "admin", [mutedAdmin]: "admin", [disabledAdmin]: "admin" },
      { [mutedAdmin]: { muteSpace: true } },
    );
    await turnOffNotification(disabledAdmin, "member_joined");
    const busEvent = event("member.joined", space.spaceId, { userId: joiningMember, role: "member" });

    await spaceEventNotifier.handle(busEvent, deps);
    await until(() => received.length === 2);
    let rows = await rowsFor(busEvent.busEventId);
    expect(rows.map((row) => row.userId).sort()).toEqual([owner, admin].sort());
    expect(rows.map((row) => row.dedupeKey).sort()).toEqual(
      [owner, admin].map((userId) => `notification:${busEvent.busEventId}:member_joined:${userId}`).sort(),
    );
    expect(rows[0]?.payload).toEqual({ actorId: joiningMember, spaceId: space.spaceId });

    await spaceEventNotifier.handle(busEvent, deps);
    rows = await rowsFor(busEvent.busEventId);
    expect(rows).toHaveLength(2);
    expect(received).toHaveLength(2);
  });

  test("reward notifications include the grant and respect the in-app setting", async () => {
    const owner = await makeUser("owner");
    const recipient = await makeUser("recipient");
    const disabledRecipient = await makeUser("disabled_reward");
    const space = await makeSpace([owner, recipient, disabledRecipient]);
    await turnOffNotification(disabledRecipient, "reward_granted");
    const busEvent = event("reward.granted", space.spaceId, {
      userId: recipient,
      reason: "gathering",
      coins: 12,
      xp: 15,
      fundCoins: 3,
      sourceBusEventId: Bun.randomUUIDv7(),
    });

    await spaceEventNotifier.handle(busEvent, deps);
    await until(() => received.length === 1);
    let rows = await rowsFor(busEvent.busEventId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.userId).toBe(recipient);
    expect(rows[0]?.payload).toEqual({
      coins: 12,
      xp: 15,
      reason: "gathering",
      spaceId: space.spaceId,
    });

    await spaceEventNotifier.handle(busEvent, deps);
    rows = await rowsFor(busEvent.busEventId);
    expect(rows).toHaveLength(1);
    expect(received).toHaveLength(1);
  });

  test("only quest participants receive a completed space quest notification", async () => {
    const owner = await makeUser("owner");
    const participant = await makeUser("participant");
    const nonParticipant = await makeUser("nonparticipant");
    const space = await makeSpace([owner, participant, nonParticipant]);
    const questId = Bun.randomUUIDv7();
    const startsAt = new Date("2026-12-01T00:00:00.000Z");
    await deps.db.insert(quests).values({
      id: questId,
      questKey: "focus_weekly",
      scope: "space",
      kind: "weekly",
      spaceId: space.spaceId,
      userId: null,
      areaKey: null,
      goal: { focus_minutes: 60 },
      startsAt,
      endsAt: new Date("2026-12-13T00:00:00.000Z"),
      completedAt: clock.now(),
    });
    await deps.db.insert(questParticipants).values({
      questId,
      userId: participant,
      firstContributedAt: new Date("2026-12-05T00:00:00.000Z"),
    });
    const incomplete = event("quest.progressed", space.spaceId, {
      questId,
      scope: "space",
      progress: { focus_minutes: 59 },
      target: { focus_minutes: 60 },
      completed: false,
    });
    const completed = event("quest.progressed", space.spaceId, {
      questId,
      scope: "space",
      progress: { focus_minutes: 60 },
      target: { focus_minutes: 60 },
      completed: true,
    });

    await spaceEventNotifier.handle(incomplete, deps);
    expect(await rowsFor(incomplete.busEventId)).toHaveLength(0);
    await spaceEventNotifier.handle(completed, deps);
    await until(() => received.length === 1);
    const rows = await rowsFor(completed.busEventId);
    expect(rows.map((row) => row.userId)).toEqual([participant]);
    expect(rows[0]?.payload).toEqual({ questId, scope: "space", spaceId: space.spaceId });
  });

  test("area unlocks notify current members except those muted or opted out", async () => {
    const owner = await makeUser("owner");
    const member = await makeUser("member");
    const mutedMember = await makeUser("muted_area");
    const disabledMember = await makeUser("disabled_area");
    const space = await makeSpace(
      [owner, member, mutedMember, disabledMember],
      {},
      {
        [mutedMember]: { muteSpace: true },
      },
    );
    await turnOffNotification(disabledMember, "area_unlocked");
    const busEvent = event("area.unlocked", space.spaceId, {
      areaKey: "rooftop-terrace",
      questId: null,
    });

    await spaceEventNotifier.handle(busEvent, deps);
    await until(() => received.length === 2);
    const rows = await rowsFor(busEvent.busEventId);
    expect(rows.map((row) => row.userId).sort()).toEqual([owner, member].sort());
    expect(rows.every((row) => row.payload.spaceId === space.spaceId)).toBe(true);
  });

  test("opened votes notify eligible voters except the creator", async () => {
    const owner = await makeUser("owner");
    const admin = await makeUser("admin");
    const member = await makeUser("member");
    const guest = await makeUser("guest");
    const recentUser = await makeUser("recent", new Date("2026-12-11T00:00:00.000Z"));
    const space = await makeSpace([owner, admin, member, guest, recentUser], {
      [admin]: "admin",
      [guest]: "guest",
    });
    const busEvent = event("vote.opened", space.spaceId, {
      voteId: Bun.randomUUIDv7(),
      itemKey: "fame_board",
      price: 600,
      createdBy: owner,
      closesAt: clock.now().getTime() + 72 * 60 * 60 * 1000,
    });

    await spaceEventNotifier.handle(busEvent, deps);
    await until(() => received.length === 2);
    const rows = await rowsFor(busEvent.busEventId);
    expect(rows.map((row) => row.userId).sort()).toEqual([admin, member].sort());
    expect(rows.every((row) => row.payload.actorId === owner)).toBe(true);
  });
});
