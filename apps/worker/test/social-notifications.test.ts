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
import { listNotifications } from "@xom/services";
import { SQL } from "bun";
import type { WorkerDeps } from "#src/consumer.ts";
import { socialNotificationsConsumer } from "#src/consumers/social-notifications.ts";

const DB = "xom_test_notif_social";
const ADMIN = process.env.TEST_DATABASE_ADMIN_URL ?? "postgres://localhost:5432/postgres";
const { meetupRsvps, meetups, notifications, posts, spaceMembers, spaces, userSettings, users, zones } =
  schema;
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
      group: "social-notifications-test",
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
  return { spaceId, zoneId };
}

function followCreated(
  followerId: string,
  targetId: string,
  busEventId = Bun.randomUUIDv7(),
): Extract<BusEvent, { type: "follow.created" }> {
  return {
    busEventId,
    type: "follow.created",
    v: 1,
    t: clock.now().getTime(),
    spaceId: null,
    data: { followerId, targetKind: "user", targetId },
  };
}

function thanksSent(
  fromUserId: string,
  toUserId: string,
  thanksId = Bun.randomUUIDv7(),
  spaceId: string | null = null,
  zoneId: string | null = null,
): Extract<BusEvent, { type: "thanks.sent" }> {
  return {
    busEventId: Bun.randomUUIDv7(),
    type: "thanks.sent",
    v: 1,
    t: clock.now().getTime(),
    spaceId,
    data: { thanksId, fromUserId, toUserId, fileId: null, zoneId },
  };
}

async function until(predicate: () => boolean) {
  const end = Date.now() + 2000;
  while (!predicate()) {
    if (Date.now() > end) throw new Error("notification event timed out");
    await Bun.sleep(2);
  }
}

function notificationEventsFor(kind: string, key: string, value: string) {
  return received.filter(
    (event): event is Extract<BusEvent, { type: "notification.created" }> =>
      event.type === "notification.created" && event.data.kind === kind && event.data.data[key] === value,
  );
}

describe("social notifications", () => {
  test("notifies a followed user, excludes self-actions, and deduplicates replay", async () => {
    const followerId = await makeUser("follower");
    const recipientId = await makeUser("recipient");
    const event = followCreated(followerId, recipientId);

    await socialNotificationsConsumer.handle(event, deps);
    await until(() => notificationEventsFor("followed", "followerId", followerId).length === 1);
    await socialNotificationsConsumer.handle(event, deps);

    const rows = (await deps.db.select().from(notifications)).filter((row) => row.userId === recipientId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("followed");
    expect(rows[0]?.payload).toEqual({ followerId, actorId: followerId });
    expect(rows[0]?.dedupeKey).toBe(`followed:${followerId}:${recipientId}`);
    expect(notificationEventsFor("followed", "followerId", followerId)).toHaveLength(1);

    const selfAction = followCreated(recipientId, recipientId);
    await socialNotificationsConsumer.handle(selfAction, deps);
    const afterSelfAction = (await deps.db.select().from(notifications)).filter(
      (row) => row.userId === recipientId,
    );
    expect(afterSelfAction).toHaveLength(1);
  });

  test("names the follower when listing, including rows written without actorId", async () => {
    const followerId = await makeUser("follower");
    const recipientId = await makeUser("recipient");
    const oldRecipientId = await makeUser("recipient");
    await socialNotificationsConsumer.handle(followCreated(followerId, recipientId), deps);
    await deps.db.insert(notifications).values({
      userId: oldRecipientId,
      kind: "followed",
      payload: { followerId },
      dedupeKey: `old:${oldRecipientId}`,
    });

    for (const userId of [recipientId, oldRecipientId]) {
      const page = await listNotifications({ db: deps.db, config: { cursorSecret: "secret" } }, userId, {
        unreadOnly: false,
        limit: 10,
      });
      expect(page.items[0]?.actor?.userId).toBe(followerId);
    }
  });

  test("asks only for a push when a follow has in-app off and push on", async () => {
    const followerId = await makeUser("follower");
    const recipientId = await makeUser("recipient");
    await deps.db.insert(userSettings).values({
      userId: recipientId,
      settings: { notifications: { followed: { in_app: false, push: true } } },
    });

    await socialNotificationsConsumer.handle(followCreated(followerId, recipientId), deps);
    await until(() => received.length === 1);

    expect(received[0]).toMatchObject({
      type: "notification.push_requested",
      spaceId: null,
      data: {
        pushDeliveryId: `followed:${followerId}:${recipientId}`,
        userId: recipientId,
        kind: "followed",
        data: { followerId, actorId: followerId },
      },
    });
    const rows = (await deps.db.select().from(notifications)).filter((row) => row.userId === recipientId);
    expect(rows).toHaveLength(0);
  });

  test("skips a follow notification when in-app and push are both off", async () => {
    const followerId = await makeUser("follower");
    const recipientId = await makeUser("recipient");
    await deps.db.insert(userSettings).values({
      userId: recipientId,
      settings: { notifications: { followed: { in_app: false, push: false } } },
    });

    await socialNotificationsConsumer.handle(followCreated(followerId, recipientId), deps);

    const rows = (await deps.db.select().from(notifications)).filter((row) => row.userId === recipientId);
    expect(rows).toHaveLength(0);
    expect(notificationEventsFor("followed", "followerId", followerId)).toHaveLength(0);
  });

  test("notifies an eligible thanks recipient once and skips self, nonmembers, muted, and disabled recipients", async () => {
    const ownerId = await makeUser("owner");
    const senderId = await makeUser("sender");
    const recipientId = await makeUser("recipient");
    const mutedId = await makeUser("muted");
    const disabledId = await makeUser("disabled");
    const outsiderId = await makeUser("outsider");
    const space = await makeSpace([ownerId, senderId, recipientId, mutedId, disabledId], {
      [mutedId]: { muteSpace: true },
    });
    await deps.db.insert(userSettings).values({
      userId: disabledId,
      settings: { notifications: { thanks_received: { in_app: false } } },
    });

    const event = thanksSent(senderId, recipientId, Bun.randomUUIDv7(), space.spaceId, space.zoneId);
    await socialNotificationsConsumer.handle(event, deps);
    await until(() => notificationEventsFor("thanks_received", "thanksId", event.data.thanksId).length === 1);
    await socialNotificationsConsumer.handle(event, deps);

    const rows = (await deps.db.select().from(notifications)).filter((row) => row.userId === recipientId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("thanks_received");
    expect(rows[0]?.spaceId).toBe(space.spaceId);
    expect(rows[0]?.payload).toEqual({ thanksId: event.data.thanksId, actorId: senderId });
    expect(rows[0]?.dedupeKey).toBe(`thanks_received:${event.data.thanksId}:${recipientId}`);
    expect(notificationEventsFor("thanks_received", "thanksId", event.data.thanksId)).toHaveLength(1);

    const selfAction = thanksSent(senderId, senderId, Bun.randomUUIDv7(), space.spaceId, space.zoneId);
    await socialNotificationsConsumer.handle(selfAction, deps);
    await socialNotificationsConsumer.handle(
      thanksSent(senderId, outsiderId, Bun.randomUUIDv7(), space.spaceId, space.zoneId),
      deps,
    );
    await socialNotificationsConsumer.handle(
      thanksSent(senderId, mutedId, Bun.randomUUIDv7(), space.spaceId, space.zoneId),
      deps,
    );
    await socialNotificationsConsumer.handle(
      thanksSent(senderId, disabledId, Bun.randomUUIDv7(), space.spaceId, space.zoneId),
      deps,
    );

    const skippedRows = (await deps.db.select().from(notifications)).filter(
      (row) => row.kind === "thanks_received" && row.spaceId === space.spaceId,
    );
    expect(skippedRows.map((row) => row.userId)).toEqual([recipientId]);
  });
});

async function makeMeetup(hostId: string, spaceId: string, invitees: readonly string[] = []) {
  const meetupId = Bun.randomUUIDv7();
  const startsAt = new Date(clock.now().getTime() + 3_600_000);
  const endsAt = new Date(startsAt.getTime() + 3_600_000);
  await deps.db.insert(meetups).values({ id: meetupId, spaceId, hostId, title: "Sync", startsAt, endsAt });
  if (invitees.length > 0)
    await deps.db.insert(meetupRsvps).values(invitees.map((userId) => ({ meetupId, userId, invited: true })));
  return { meetupId, startsAt: startsAt.getTime(), endsAt: endsAt.getTime() };
}

const rowsOf = async (userId: string) =>
  (await deps.db.select().from(notifications)).filter((row) => row.userId === userId);

describe("meetup notifications", () => {
  test("tells each invitee once, skipping the host and muted xóm", async () => {
    const hostId = await makeUser("host");
    const guestId = await makeUser("guest");
    const mutedId = await makeUser("muted");
    const space = await makeSpace([hostId, guestId, mutedId], { [mutedId]: { muteSpace: true } });
    const { meetupId, startsAt, endsAt } = await makeMeetup(hostId, space.spaceId, [
      hostId,
      guestId,
      mutedId,
    ]);
    const event = {
      busEventId: Bun.randomUUIDv7(),
      type: "meetup.created",
      v: 1,
      t: clock.now().getTime(),
      spaceId: space.spaceId,
      data: { meetupId, hostId, zoneId: null, startsAt, endsAt },
    } as const;

    await socialNotificationsConsumer.handle(event, deps);
    await socialNotificationsConsumer.handle(
      { ...event, type: "meetup.updated", data: { meetupId, zoneId: null, startsAt, endsAt } },
      deps,
    );

    const rows = await rowsOf(guestId);
    expect(rows.map((row) => row.kind)).toEqual(["meetup_invited"]);
    expect(rows[0]?.payload).toEqual({ actorId: hostId, meetupId });
    expect(await rowsOf(hostId)).toHaveLength(0);
    expect(await rowsOf(mutedId)).toHaveLength(0);
  });

  test("tells the host about a comment on their meetup, not their own", async () => {
    const hostId = await makeUser("host");
    const guestId = await makeUser("guest");
    const space = await makeSpace([hostId, guestId]);
    const { meetupId } = await makeMeetup(hostId, space.spaceId);
    const comment = (authorId: string) =>
      ({
        busEventId: Bun.randomUUIDv7(),
        type: "comment.created",
        v: 1,
        t: clock.now().getTime(),
        spaceId: space.spaceId,
        data: { commentId: Bun.randomUUIDv7(), authorId, targetKind: "meetup", targetId: meetupId },
      }) as const;

    await socialNotificationsConsumer.handle(comment(guestId), deps);
    await socialNotificationsConsumer.handle(comment(hostId), deps);

    const rows = await rowsOf(hostId);
    expect(rows.map((row) => row.kind)).toEqual(["meetup_commented"]);
    expect(rows[0]?.payload).toEqual({ actorId: guestId, meetupId });
  });
});

async function pushOnly(userId: string, kind: string) {
  await deps.db
    .insert(userSettings)
    .values({ userId, settings: { notifications: { [kind]: { in_app: false, push: true } } } });
}

async function expectPushOnly(userId: string, kind: string, pushDeliveryId: string) {
  await until(() => received.length === 1);
  expect(received[0]).toMatchObject({
    type: "notification.push_requested",
    data: { userId, kind, pushDeliveryId },
  });
  const rows = (await deps.db.select().from(notifications)).filter((row) => row.userId === userId);
  expect(rows).toHaveLength(0);
}

describe("meetup notifications with in-app off and push on", () => {
  test("asks for a push to an invitee", async () => {
    const hostId = await makeUser("host");
    const guestId = await makeUser("guest");
    const space = await makeSpace([hostId, guestId]);
    const { meetupId, startsAt, endsAt } = await makeMeetup(hostId, space.spaceId, [guestId]);
    await pushOnly(guestId, "meetup_invited");

    await socialNotificationsConsumer.handle(
      {
        busEventId: Bun.randomUUIDv7(),
        type: "meetup.created",
        v: 1,
        t: clock.now().getTime(),
        spaceId: space.spaceId,
        data: { meetupId, hostId, zoneId: null, startsAt, endsAt },
      },
      deps,
    );

    await expectPushOnly(guestId, "meetup_invited", `meetup_invited:${meetupId}:${guestId}`);
  });

  test("asks for a push to the host about a comment", async () => {
    const hostId = await makeUser("host");
    const guestId = await makeUser("guest");
    const space = await makeSpace([hostId, guestId]);
    const { meetupId } = await makeMeetup(hostId, space.spaceId);
    await pushOnly(hostId, "meetup_commented");
    const commentId = Bun.randomUUIDv7();

    await socialNotificationsConsumer.handle(
      {
        busEventId: Bun.randomUUIDv7(),
        type: "comment.created",
        v: 1,
        t: clock.now().getTime(),
        spaceId: space.spaceId,
        data: { commentId, authorId: guestId, targetKind: "meetup", targetId: meetupId },
      },
      deps,
    );

    await expectPushOnly(hostId, "meetup_commented", `meetup_commented:${commentId}:${hostId}`);
  });
});

async function makePost(authorId: string, spaceId: string | null = null, deletedAt: Date | null = null) {
  const postId = Bun.randomUUIDv7();
  await deps.db.insert(posts).values({
    id: postId,
    authorId,
    spaceId,
    audience: spaceId ? "members" : "public",
    body: "hi",
    deletedAt,
  });
  return postId;
}

function commentCreated(authorId: string, postId: string): Extract<BusEvent, { type: "comment.created" }> {
  return {
    busEventId: Bun.randomUUIDv7(),
    type: "comment.created",
    v: 1,
    t: clock.now().getTime(),
    spaceId: null,
    data: { commentId: Bun.randomUUIDv7(), authorId, targetKind: "post", targetId: postId },
  };
}

function reactionAdded(userId: string, postId: string): Extract<BusEvent, { type: "reaction.added" }> {
  return {
    busEventId: Bun.randomUUIDv7(),
    type: "reaction.added",
    v: 1,
    t: clock.now().getTime(),
    spaceId: null,
    data: { userId, targetKind: "post", targetId: postId, emoji: "\u2764\ufe0f" },
  };
}

const rowsFor = async (userId: string) =>
  (await deps.db.select().from(notifications)).filter((row) => row.userId === userId);

describe("post notifications", () => {
  test("tells the author about each comment once, and not about their own", async () => {
    const authorId = await makeUser("author");
    const otherId = await makeUser("other");
    const postId = await makePost(authorId);
    const event = commentCreated(otherId, postId);

    await socialNotificationsConsumer.handle(event, deps);
    await socialNotificationsConsumer.handle(event, deps);
    await socialNotificationsConsumer.handle(commentCreated(authorId, postId), deps);

    const rows = await rowsFor(authorId);
    expect(rows.map((row) => row.kind)).toEqual(["post_commented"]);
    expect(rows[0]?.payload).toEqual({ actorId: otherId, postId });
  });

  test("tells the author once per person who reacts, whatever the emoji", async () => {
    const authorId = await makeUser("author");
    const otherId = await makeUser("other");
    const postId = await makePost(authorId);

    await socialNotificationsConsumer.handle(reactionAdded(otherId, postId), deps);
    await socialNotificationsConsumer.handle(reactionAdded(otherId, postId), deps);

    const rows = await rowsFor(authorId);
    expect(rows.map((row) => row.kind)).toEqual(["post_reacted"]);
    expect(rows[0]?.payload).toEqual({ actorId: otherId, postId });
  });

  test("respects the setting, muted and left xóm, and deleted posts", async () => {
    const otherId = await makeUser("other");
    const disabledId = await makeUser("disabled");
    const mutedId = await makeUser("muted");
    const leftId = await makeUser("left");
    const goneId = await makeUser("gone");
    const space = await makeSpace([otherId, mutedId], { [mutedId]: { muteSpace: true } });
    await deps.db.insert(userSettings).values({
      userId: disabledId,
      settings: { notifications: { post_commented: { in_app: false } } },
    });
    const cases = [
      [disabledId, await makePost(disabledId)],
      [mutedId, await makePost(mutedId, space.spaceId)],
      [leftId, await makePost(leftId, space.spaceId)],
      [goneId, await makePost(goneId, null, clock.now())],
    ] as const;

    for (const [userId, postId] of cases) {
      await socialNotificationsConsumer.handle(commentCreated(otherId, postId), deps);
      expect(await rowsFor(userId)).toHaveLength(0);
    }
  });
});

describe("post notifications with in-app off and push on", () => {
  test("asks for a push about a comment", async () => {
    const authorId = await makeUser("author");
    const commenterId = await makeUser("commenter");
    const postId = await makePost(authorId);
    await pushOnly(authorId, "post_commented");
    const event = commentCreated(commenterId, postId);
    await socialNotificationsConsumer.handle(event, deps);
    await expectPushOnly(authorId, "post_commented", `post_commented:${event.data.commentId}:${authorId}`);
  });

  test("asks for a push about a reaction", async () => {
    const authorId = await makeUser("author");
    const reactorId = await makeUser("reactor");
    const postId = await makePost(authorId);
    await pushOnly(authorId, "post_reacted");
    await socialNotificationsConsumer.handle(reactionAdded(reactorId, postId), deps);
    await expectPushOnly(authorId, "post_reacted", `post_reacted:${postId}:${reactorId}:${authorId}`);
  });
});
