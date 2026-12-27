import { afterAll, beforeAll, describe, expect, test } from "bun:test";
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
import { chatMentionNotifier } from "#src/consumers/chat-mention-notifier.ts";
import { notificationPushNotifier } from "#src/consumers/notification-push-notifier.ts";

const DB = "xom_test_notif_dm";
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { follows, notifications, pushSubscriptions, spaceMembers, spaces, userSettings, users } = schema;
const bus = new MemoryEventBus();
const clock = new FakeClock(new Date("2026-12-12T00:00:00.000Z"));
const pushRequests: BusEvent[] = [];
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
    { group: "dm-test", consumer: "observer", types: ["notification.push_requested"] },
    async (event) => void pushRequests.push(event),
  );
});

afterAll(async () => {
  await observer?.stop();
  await close?.();
  const admin = new SQL(ADMIN, { max: 1 });
  await admin.unsafe(`DROP DATABASE IF EXISTS ${DB} WITH (FORCE)`);
  await admin.close();
});

async function makeUser(settings?: Record<string, unknown>): Promise<string> {
  userNumber++;
  const userId = Bun.randomUUIDv7();
  await deps.db.insert(users).values({
    id: userId,
    handle: `dm_${userNumber}`,
    email: `dm${userNumber}@ex.vn`,
    displayName: `Dm ${userNumber}`,
  });
  if (settings) await deps.db.insert(userSettings).values({ userId, settings });
  return userId;
}

function dmSent(senderId: string, toUserId: string): Extract<BusEvent, { type: "chat.sent" }> {
  return {
    busEventId: Bun.randomUUIDv7(),
    type: "chat.sent",
    v: 2,
    t: clock.now().getTime(),
    spaceId: null,
    data: {
      chatMessageId: Bun.randomUUIDv7(),
      channel: "dm",
      senderId,
      zoneId: null,
      toUserId,
      fileIds: [],
      chatImageIds: [],
      length: 2,
      mentions: [],
      mentionAll: false,
    },
  };
}

const rowsOf = async (userId: string) =>
  (await deps.db.select().from(notifications)).filter((row) => row.userId === userId);

describe("direct message notifications", () => {
  test("writes one notification per message for the recipient", async () => {
    const senderId = await makeUser();
    const recipientId = await makeUser();
    const event = dmSent(senderId, recipientId);

    await chatMentionNotifier.handle(event, deps);
    await chatMentionNotifier.handle(event, deps);

    const rows = await rowsOf(recipientId);
    expect(rows.map((row) => row.kind)).toEqual(["chat_dm"]);
    expect(rows[0]?.payload).toEqual({
      actorId: senderId,
      senderId,
      chatMessageId: event.data.chatMessageId,
    });
    expect(await rowsOf(senderId)).toHaveLength(0);
  });

  test("asks for push only when in-app is off, and does nothing when both are off", async () => {
    const senderId = await makeUser();
    const pushOnly = await makeUser({ notifications: { chat_dm: { in_app: false, push: true } } });
    const off = await makeUser({ notifications: { chat_dm: { in_app: false, push: false } } });

    await chatMentionNotifier.handle(dmSent(senderId, pushOnly), deps);
    await chatMentionNotifier.handle(dmSent(senderId, off), deps);
    await Bun.sleep(20);

    expect(await rowsOf(pushOnly)).toHaveLength(0);
    expect(await rowsOf(off)).toHaveLength(0);
    expect(pushRequests.map((event) => (event.data as { userId: string }).userId)).toEqual([pushOnly]);
  });
});

describe("direct message push while busy", () => {
  async function busyRecipient() {
    const recipientId = await makeUser();
    const spaceId = Bun.randomUUIDv7();
    await deps.db.transaction(async (tx) => {
      await tx
        .insert(spaces)
        .values({ id: spaceId, name: "Busy", templateKey: "team_office", createdBy: recipientId });
      await tx.insert(spaceMembers).values({ spaceId, userId: recipientId, role: "owner" });
    });
    await deps.db.insert(pushSubscriptions).values({
      userId: recipientId,
      endpoint: `https://fcm.googleapis.com/${recipientId}`,
      p256dh: "p256dh",
      auth: "auth",
    });
    await deps.presenceStore.set(spaceId, recipientId, { state: "busy", connectedAt: clock.now().getTime() });
    return recipientId;
  }

  async function pushesFor(senderId: string, recipientId: string) {
    const notifier = new FakeNotifier();
    await notificationPushNotifier.handle(
      {
        busEventId: Bun.randomUUIDv7(),
        type: "notification.created",
        v: 1,
        t: clock.now().getTime(),
        spaceId: null,
        data: {
          notificationId: Bun.randomUUIDv7(),
          userId: recipientId,
          kind: "chat_dm",
          data: { senderId, actorId: senderId, chatMessageId: Bun.randomUUIDv7() },
        },
      },
      { ...deps, notifier },
    );
    return notifier.sent.length;
  }

  test("drops the push when the sender is not a friend", async () => {
    const senderId = await makeUser();
    const recipientId = await busyRecipient();
    expect(await pushesFor(senderId, recipientId)).toBe(0);
  });

  test("still pushes a message from a friend", async () => {
    const senderId = await makeUser();
    const recipientId = await busyRecipient();
    await deps.db.insert(follows).values([
      { followerId: senderId, targetKind: "user", targetUserId: recipientId },
      { followerId: recipientId, targetKind: "user", targetUserId: senderId },
    ]);
    expect(await pushesFor(senderId, recipientId)).toBe(1);
  });
});
