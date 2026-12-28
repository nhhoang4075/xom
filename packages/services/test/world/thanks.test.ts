import { expect, test } from "bun:test";
import { FakeClock, MemoryEventBus, MemoryRewardCapStore } from "@xom/adapters";
import { eq } from "drizzle-orm";
import {
  dailyCapKey,
  listPendingThanksEvents,
  markThanksEventsPublished,
  notifyThanksReceived,
  rewardThanks,
  sendThanks,
} from "#src/index.ts";
import { schema as s } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("world_thanks");
test("requires overlapping co-presence, persists a single thank and enforces pair cap under concurrency", async () => {
  const at = Date.now();
  const a = await makeUser(deps.db, "thanks_a");
  const b = await makeUser(deps.db, "thanks_b");
  const spaceId = await makeSpace(deps.db, a);
  await deps.db.insert(s.spaceMembers).values({ spaceId, userId: b, role: "member" });
  const zoneId = Bun.randomUUIDv7();
  await deps.db.insert(s.zones).values({ id: zoneId, spaceId, zoneKey: "test", name: "Room" });
  const send = (clientMsgId = crypto.randomUUID()) =>
    sendThanks(deps, { spaceId, fromUserId: a, toUserId: b, clientMsgId, at });
  expect(await send()).toMatchObject({ error: "forbidden" });
  await deps.db.insert(s.zoneVisits).values([
    {
      spaceId,
      zoneId,
      userId: a,
      enteredAt: new Date(at - 240000),
      lastSeenAt: new Date(at - 180000),
      leftAt: new Date(at - 180000),
    },
    {
      spaceId,
      zoneId,
      userId: b,
      enteredAt: new Date(at - 120000),
      lastSeenAt: new Date(at - 60000),
      leftAt: new Date(at - 60000),
    },
  ]);
  expect(await send()).toMatchObject({ error: "forbidden" });
  await deps.db.insert(s.zoneVisits).values({
    spaceId,
    zoneId,
    userId: a,
    enteredAt: new Date(at - 100000),
    lastSeenAt: new Date(at),
    leftAt: new Date(at),
  });
  const key = crypto.randomUUID();
  const first = await send(key);
  expect(first).toMatchObject({ replay: false });
  expect(await send(key)).toMatchObject({ replay: true });
  const concurrent = await Promise.all([send(), send()]);
  expect(concurrent.filter((r) => "error" in r)).toEqual([{ error: "cap_reached" }]);
  const events = await listPendingThanksEvents(deps, 100);
  expect(events.filter((e) => e.spaceId === spaceId)).toHaveLength(2);
  expect(await listPendingThanksEvents(deps, 100)).toEqual(events);
  const clock = new FakeClock(new Date(at));
  const engine = {
    ...deps,
    clock,
    capStore: new MemoryRewardCapStore(clock),
    eventBus: new MemoryEventBus(),
  };
  for (const event of events.filter((e) => e.spaceId === spaceId)) {
    await rewardThanks(engine, event);
    await rewardThanks(engine, { ...event, busEventId: Bun.randomUUIDv7() });
    await notifyThanksReceived(engine, event);
    await notifyThanksReceived(engine, event);
  }
  const wallets = await deps.db.select().from(s.wallets).where(eq(s.wallets.userId, b));
  expect(wallets.find((w) => w.currency === "xp")?.balance).toBe(6);
  expect(wallets.find((w) => w.currency === "coin")?.balance).toBe(6);
  expect(
    (await deps.db.select().from(s.notifications).where(eq(s.notifications.userId, b))).filter(
      (n) => n.kind === "thanks_received",
    ),
  ).toHaveLength(2);
  await markThanksEventsPublished(
    deps,
    events.filter((e) => e.spaceId === spaceId).map((e) => e.data.thanksId),
  );
  expect((await listPendingThanksEvents(deps, 100)).filter((e) => e.spaceId === spaceId)).toHaveLength(0);
});

test("reward uses remaining shared daily cap without fund split and records zero idempotently", async () => {
  const at = Date.parse("2026-12-28T03:00:00Z");
  const a = await makeUser(deps.db, "thanks_cap_a");
  const b = await makeUser(deps.db, "thanks_cap_b");
  await deps.db
    .update(s.users)
    .set({ createdAt: new Date(at - 10 * 86400000) })
    .where(eq(s.users.id, b));
  const spaceId = await makeSpace(deps.db, a);
  await deps.db.insert(s.spaceMembers).values({ spaceId, userId: b, role: "member" });
  const clock = new FakeClock(new Date(at));
  const capStore = new MemoryRewardCapStore(clock);
  const engine = { ...deps, clock, capStore, eventBus: new MemoryEventBus() };
  await capStore.add(dailyCapKey(b, at, "Asia/Ho_Chi_Minh", "coins"), 148, 172800);
  for (let i = 0; i < 2; i++) {
    const id = Bun.randomUUIDv7();
    await deps.db
      .insert(s.thanks)
      .values({ id, spaceId, fromUserId: a, toUserId: b, createdAt: new Date(at) });
    const event = {
      type: "thanks.sent",
      v: 1,
      busEventId: Bun.randomUUIDv7(),
      spaceId,
      t: at,
      data: { thanksId: id, fromUserId: a, toUserId: b, fileId: null, zoneId: null },
    } as const;
    await rewardThanks(engine, event);
    await rewardThanks(engine, event);
  }
  const wallets = await deps.db.select().from(s.wallets).where(eq(s.wallets.userId, b));
  expect(wallets.find((w) => w.currency === "coin")?.balance).toBe(2);
  expect(wallets.find((w) => w.currency === "xp")?.balance).toBe(2);
  expect(
    (await deps.db.select().from(s.ledgerEntries)).filter(
      (e) => e.reason === "fund_share" && e.refKind === "thanks",
    ),
  ).toHaveLength(0);
});

test("stale open visits cannot authorize thanks and an attachment must be a visible document of the recipient", async () => {
  const at = Date.now();
  const a = await makeUser(deps.db, "thanks_file_a"),
    b = await makeUser(deps.db, "thanks_file_b");
  const spaceId = await makeSpace(deps.db, a);
  await deps.db.insert(s.spaceMembers).values({ spaceId, userId: b, role: "member" });
  const zoneId = Bun.randomUUIDv7();
  await deps.db.insert(s.zones).values({ id: zoneId, spaceId, zoneKey: "room", name: "Room" });
  const [stale] = await deps.db
    .insert(s.zoneVisits)
    .values({
      spaceId,
      zoneId,
      userId: a,
      enteredAt: new Date(at - 400000),
      lastSeenAt: new Date(at - 350000),
    })
    .returning();
  await deps.db.insert(s.zoneVisits).values({
    spaceId,
    zoneId,
    userId: b,
    enteredAt: new Date(at - 100000),
    lastSeenAt: new Date(at),
    leftAt: new Date(at),
  });
  const send = (fileId?: string) =>
    sendThanks(deps, { spaceId, fromUserId: a, toUserId: b, clientMsgId: crypto.randomUUID(), at, fileId });
  expect(await send()).toMatchObject({ error: "forbidden" });
  await deps.db
    .update(s.zoneVisits)
    .set({ leftAt: new Date(at - 350000) })
    .where(eq(s.zoneVisits.id, stale!.id));
  await deps.db.insert(s.zoneVisits).values({
    spaceId,
    zoneId,
    userId: a,
    enteredAt: new Date(at - 90000),
    lastSeenAt: new Date(at),
    leftAt: new Date(at),
  });
  const insertFile = async (uploadedBy: string, zoneId: string | null) => {
    const id = Bun.randomUUIDv7();
    await deps.db.insert(s.files).values({
      id,
      spaceId,
      zoneId,
      name: "Doc",
      objectKey: id,
      sizeBytes: 1,
      mime: "text/plain",
      uploadedBy,
      completedAt: new Date(at),
    });
    return id;
  };
  expect(await send(await insertFile(a, null))).toMatchObject({ error: "forbidden" });
  expect(await send(await insertFile(b, zoneId))).toMatchObject({ error: "forbidden" });
  const fileId = await insertFile(b, null);
  expect(await send(fileId)).toMatchObject({ replay: false });
  expect((await listPendingThanksEvents(deps, 100)).find((e) => e.spaceId === spaceId)?.data.fileId).toBe(
    fileId,
  );
});
