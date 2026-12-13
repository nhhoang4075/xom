import { describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import { countUnreadNotifications, listNotifications, markNotificationsRead } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { useServices } from "#test/setup.ts";

const { notifications } = schema;
const { deps, signUp, codeOf } = useServices("notifications");

async function seedNotification(
  userId: string,
  kind: string,
  createdAt: Date,
  payload: Record<string, unknown> = {},
  readAt: Date | null = null,
) {
  const id = deps.ids.uuid();
  await deps.db.insert(notifications).values({
    id,
    userId,
    kind,
    spaceId: null,
    payload,
    readAt,
    createdAt,
    updatedAt: createdAt,
  });
  return id;
}

describe("notifications", () => {
  test("lists only own notifications with cursor pagination and actor hydration", async () => {
    const alice = (await signUp("alice")).user.id;
    const bob = (await signUp("bob")).user.id;
    const base = deps.clock.now().getTime();

    const n1 = await seedNotification(alice, "followed", new Date(base - 3000), { actorId: bob });
    const n2 = await seedNotification(alice, "mention", new Date(base - 2000), { actorId: bob });
    const n3 = await seedNotification(alice, "meetup_invited", new Date(base - 1000));
    await seedNotification(bob, "followed", new Date(base), { actorId: alice });
    await seedNotification(alice, "unknown.future_kind", new Date(base + 1000));

    const page1 = await listNotifications(deps, alice, { unreadOnly: false, limit: 2 });
    expect(page1.items.map((n) => n.notificationId)).toEqual([n3, n2]);
    expect(page1.items[0]?.actor).toBeNull();
    expect(page1.items[1]?.actor?.userId).toBe(bob);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await listNotifications(deps, alice, {
      unreadOnly: false,
      cursor: page1.nextCursor ?? undefined,
      limit: 2,
    });
    expect(page2.items.map((n) => n.notificationId)).toEqual([n1]);
    expect(page2.nextCursor).toBeNull();

    expect(
      await codeOf(listNotifications(deps, alice, { unreadOnly: false, cursor: "bad.cursor", limit: 2 })),
    ).toBe("validation_failed");
  });

  test("counts unread and marks read without touching other users' notifications", async () => {
    const alice = (await signUp("alice2")).user.id;
    const bob = (await signUp("bob2")).user.id;
    const base = deps.clock.now().getTime();

    const a1 = await seedNotification(alice, "followed", new Date(base - 2000));
    const a2 = await seedNotification(alice, "mention", new Date(base - 1000));
    const b1 = await seedNotification(bob, "followed", new Date(base));
    await seedNotification(alice, "unknown.future_kind", new Date(base + 1000));

    expect(await countUnreadNotifications(deps, alice)).toBe(2);
    expect(await countUnreadNotifications(deps, bob)).toBe(1);

    await markNotificationsRead(deps, alice, { notificationIds: [a1, b1] });

    const [marked] = await deps.db.select().from(notifications).where(eq(notifications.id, a1));
    expect(marked?.readAt).toEqual(deps.clock.now());
    expect(marked?.updatedAt).toEqual(new Date(base - 2000));
    expect(await countUnreadNotifications(deps, alice)).toBe(1);
    expect(await countUnreadNotifications(deps, bob)).toBe(1);

    const unreadOnly = await listNotifications(deps, alice, { unreadOnly: true, limit: 10 });
    expect(unreadOnly.items.map((n) => n.notificationId)).toEqual([a2]);

    await markNotificationsRead(deps, alice, { all: true });
    const [markedAll] = await deps.db.select().from(notifications).where(eq(notifications.id, a2));
    expect(markedAll?.readAt).toEqual(deps.clock.now());
    expect(markedAll?.updatedAt).toEqual(new Date(base - 1000));
    expect(await countUnreadNotifications(deps, alice)).toBe(0);
    expect(await countUnreadNotifications(deps, bob)).toBe(1);
  });
});
