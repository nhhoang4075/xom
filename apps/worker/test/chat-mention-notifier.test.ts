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
import { type BusEvent, CHAT_SENT_EVENT_VERSION } from "@xom/protocol/bus";
import { SQL } from "bun";
import type { WorkerDeps } from "#src/consumer.ts";
import { chatMentionNotifier } from "#src/consumers/chat-mention-notifier.ts";

const DB = `${process.env.TEST_DB_NAME ?? "xom_worker_test"}_notif_mention`;
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { notifications, spaceMembers, spaces, userSettings, users, zoneVisits, zones } = schema;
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
    presenceStore: new MemoryPresenceStore(clock),
    ids: randomIds,
    logger: { info() {}, warn() {}, error() {} },
  };
  observer = await bus.subscribe(
    {
      group: "chat-mention-notifier-test",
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

async function makeSpace(
  userIds: readonly string[],
  memberSettings: Record<string, Record<string, unknown>> = {},
) {
  const [ownerId, ...memberIds] = userIds;
  if (!ownerId) throw new Error("ownerId is required");
  const spaceId = Bun.randomUUIDv7();
  const zoneId = Bun.randomUUIDv7();
  await deps.db.transaction(async (tx) => {
    await tx.insert(spaces).values({
      id: spaceId,
      name: "Notification test",
      templateKey: "team_office",
      createdBy: ownerId,
    });
    await tx.insert(spaceMembers).values([
      { spaceId, userId: ownerId, role: "owner" },
      ...memberIds.map((userId) => ({
        spaceId,
        userId,
        role: "member" as const,
        settings: memberSettings[userId] ?? {},
      })),
    ]);
  });
  await deps.db.insert(zones).values({ id: zoneId, spaceId, zoneKey: "meeting", name: "Meeting" });
  return { spaceId, zoneId, ownerId, memberIds };
}

async function occupyZone(spaceId: string, zoneId: string, userIds: readonly string[]) {
  const at = clock.now();
  await deps.db.insert(zoneVisits).values(
    userIds.map((userId) => ({
      id: Bun.randomUUIDv7(),
      spaceId,
      zoneId,
      userId,
      enteredAt: at,
      lastSeenAt: at,
    })),
  );
}

function chatSent(
  values: Partial<Extract<BusEvent, { type: "chat.sent" }>["data"]> &
    Pick<Extract<BusEvent, { type: "chat.sent" }>["data"], "chatMessageId" | "senderId">,
  spaceId: string,
): Extract<BusEvent, { type: "chat.sent" }> {
  return {
    busEventId: Bun.randomUUIDv7(),
    type: "chat.sent",
    v: CHAT_SENT_EVENT_VERSION,
    t: clock.now().getTime(),
    spaceId,
    data: {
      channel: values.channel ?? "space",
      chatMessageId: values.chatMessageId,
      senderId: values.senderId,
      zoneId: values.zoneId ?? null,
      toUserId: values.toUserId ?? null,
      fileIds: values.fileIds ?? [],
      chatImageIds: values.chatImageIds ?? [],
      length: values.length ?? 20,
      mentions: values.mentions ?? [],
      mentionAll: values.mentionAll ?? false,
    },
  };
}

async function until(predicate: () => boolean) {
  const end = Date.now() + 2000;
  while (!predicate()) {
    if (Date.now() > end) throw new Error("notification event timed out");
    await Bun.sleep(2);
  }
}

function notificationEventsFor(chatMessageId: string) {
  return received.filter(
    (event): event is Extract<BusEvent, { type: "notification.created" }> =>
      event.type === "notification.created" && event.data.data.chatMessageId === chatMessageId,
  );
}

function pushRequestedEventsFor(chatMessageId: string) {
  return received.filter(
    (event): event is Extract<BusEvent, { type: "notification.push_requested" }> =>
      event.type === "notification.push_requested" && event.data.data.chatMessageId === chatMessageId,
  );
}

describe("chat mention notifications", () => {
  test("creates one row per mentioned member except the sender and replay emits nothing", async () => {
    const sender = await makeUser("sender");
    const first = await makeUser("first");
    const second = await makeUser("second");
    const space = await makeSpace([sender, first, second]);
    const event = chatSent(
      {
        chatMessageId: Bun.randomUUIDv7(),
        senderId: sender,
        mentions: [sender, first, second],
        length: 20,
      },
      space.spaceId,
    );

    await chatMentionNotifier.handle(event, deps);
    await until(() => notificationEventsFor(event.data.chatMessageId).length === 2);
    let rows = (await deps.db.select().from(notifications)).filter((row) => row.spaceId === space.spaceId);
    expect(rows.map((row) => row.userId).sort()).toEqual([first, second].sort());
    expect(rows.map((row) => row.dedupeKey).sort()).toEqual(
      [
        `mention:${event.data.chatMessageId}:${first}`,
        `mention:${event.data.chatMessageId}:${second}`,
      ].sort(),
    );
    expect(rows.every((row) => row.payload.text === undefined)).toBe(true);
    expect(rows[0]?.payload).toEqual({
      chatMessageId: event.data.chatMessageId,
      channel: "space",
      spaceId: space.spaceId,
      zoneId: null,
      senderId: sender,
      mentionAll: false,
    });

    await chatMentionNotifier.handle(event, deps);
    rows = (await deps.db.select().from(notifications)).filter((row) => row.spaceId === space.spaceId);
    expect(rows).toHaveLength(2);
    expect(notificationEventsFor(event.data.chatMessageId)).toHaveLength(2);
    expect(pushRequestedEventsFor(event.data.chatMessageId)).toHaveLength(0);
  });

  test("mentionAll fans out to space members except the sender and respects mute and account settings", async () => {
    const sender = await makeUser("sender");
    const first = await makeUser("first");
    const second = await makeUser("second");
    const muted = await makeUser("muted");
    const spaceMuted = await makeUser("space_muted");
    const disabled = await makeUser("disabled");
    const space = await makeSpace([sender, first, second, muted, spaceMuted, disabled], {
      [muted]: { muteSpaceChat: true },
      [spaceMuted]: { muteSpace: true },
    });
    await deps.db.insert(userSettings).values({
      userId: disabled,
      settings: { notifications: { mention: { in_app: false } } },
    });
    const event = chatSent(
      { chatMessageId: Bun.randomUUIDv7(), senderId: sender, mentionAll: true },
      space.spaceId,
    );

    await chatMentionNotifier.handle(event, deps);
    await until(
      () =>
        notificationEventsFor(event.data.chatMessageId).length === 2 &&
        pushRequestedEventsFor(event.data.chatMessageId).length === 1,
    );
    const rows = (await deps.db.select().from(notifications)).filter((row) => row.spaceId === space.spaceId);
    expect(rows.map((row) => row.userId).sort()).toEqual([first, second].sort());
    expect(rows.every((row) => row.payload.mentionAll === true)).toBe(true);
    const pushOnlyEvent = pushRequestedEventsFor(event.data.chatMessageId)[0];
    expect(pushOnlyEvent?.data).toMatchObject({
      userId: disabled,
      kind: "mention",
      pushDeliveryId: `mention:${event.data.chatMessageId}:${disabled}`,
    });
  });

  test("push-only mentions use a stable delivery id on replay and skip when both channels are disabled", async () => {
    const sender = await makeUser("sender");
    const pushOnly = await makeUser("push_only");
    const disabled = await makeUser("disabled");
    const space = await makeSpace([sender, pushOnly, disabled]);
    await deps.db.insert(userSettings).values([
      { userId: pushOnly, settings: { notifications: { mention: { in_app: false, push: true } } } },
      { userId: disabled, settings: { notifications: { mention: { in_app: false, push: false } } } },
    ]);
    const event = chatSent(
      {
        chatMessageId: Bun.randomUUIDv7(),
        senderId: sender,
        mentions: [pushOnly, disabled],
      },
      space.spaceId,
    );

    await chatMentionNotifier.handle(event, deps);
    await until(() => pushRequestedEventsFor(event.data.chatMessageId).length === 1);
    await chatMentionNotifier.handle(event, deps);
    await until(() => pushRequestedEventsFor(event.data.chatMessageId).length === 2);

    const pushEvents = pushRequestedEventsFor(event.data.chatMessageId);
    expect(pushEvents.map((pushEvent) => pushEvent.data.pushDeliveryId)).toEqual([
      `mention:${event.data.chatMessageId}:${pushOnly}`,
      `mention:${event.data.chatMessageId}:${pushOnly}`,
    ]);
    expect(
      (await deps.db.select().from(notifications)).filter((row) => row.spaceId === space.spaceId),
    ).toHaveLength(0);
  });

  test("zone mentionAll includes current zone members only", async () => {
    const sender = await makeUser("sender");
    const first = await makeUser("first");
    const second = await makeUser("second");
    const outside = await makeUser("outside");
    const space = await makeSpace([sender, first, second, outside]);
    await occupyZone(space.spaceId, space.zoneId, [sender, first, second]);
    const event = chatSent(
      {
        channel: "zone",
        chatMessageId: Bun.randomUUIDv7(),
        senderId: sender,
        zoneId: space.zoneId,
        mentionAll: true,
      },
      space.spaceId,
    );

    await chatMentionNotifier.handle(event, deps);
    await until(() => notificationEventsFor(event.data.chatMessageId).length === 2);
    const rows = (await deps.db.select().from(notifications)).filter(
      (row) => row.spaceId === space.spaceId && row.kind === "mention",
    );
    expect(rows.map((row) => row.userId).sort()).toEqual([first, second].sort());
  });
});
