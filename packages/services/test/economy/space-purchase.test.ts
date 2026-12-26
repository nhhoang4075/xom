import { expect, test } from "bun:test";
import { MemoryEventBus } from "@xom/adapters";
import { schema } from "@xom/db";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq, sql } from "drizzle-orm";
import { createSpacePurchase } from "#src/economy/space-purchase.ts";
import { adjustWallet, getFund, publishSpacePurchases, publishWalletChanges } from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("space_purchase");
const { itemPurchasePublications, items, ledgerEntries, spaceItems, spaceMembers, walletChanges } = schema;

async function fundedSpace(handle: string, amount: number) {
  const owner = await makeUser(deps.db, handle);
  const spaceId = await makeSpace(deps.db, owner);
  await adjustWallet(deps, {
    owner: { spaceId },
    currency: "coin",
    delta: amount,
    idempotencyKey: `test-fund:${spaceId}`,
  });
  return { owner, spaceId };
}

test("only staff can buy, and a price above 500 Xu never changes the fund or creates an item", async () => {
  const { owner, spaceId } = await fundedSpace("shop_threshold", 1000);
  const admin = await makeUser(deps.db, "shop_admin");
  const member = await makeUser(deps.db, "shop_member");
  const guest = await makeUser(deps.db, "shop_guest");
  const outsider = await makeUser(deps.db, "shop_outsider");
  await deps.db.insert(spaceMembers).values([
    { spaceId, userId: admin, role: "admin" },
    { spaceId, userId: member, role: "member" },
    { spaceId, userId: guest, role: "guest" },
  ]);

  const itemKey = "whiteboard";
  await deps.db.update(items).set({ price: 501 }).where(eq(items.itemKey, itemKey));
  try {
    for (const actor of [member, guest, outsider]) {
      await expect(
        createSpacePurchase(deps, actor, spaceId, "test-purchase", { itemKey }),
      ).rejects.toMatchObject({
        code: "forbidden",
      });
    }
    for (const actor of [owner, admin]) {
      await expect(
        createSpacePurchase(deps, actor, spaceId, "test-purchase", { itemKey }),
      ).rejects.toMatchObject({
        code: "vote_required",
      });
    }
    expect((await getFund(deps, owner, spaceId)).balance).toBe(1000);
    expect(await deps.db.select().from(spaceItems).where(eq(spaceItems.spaceId, spaceId))).toHaveLength(0);
    expect(
      await deps.db.select().from(ledgerEntries).where(eq(ledgerEntries.reason, "purchase")),
    ).toHaveLength(0);
    expect(await deps.db.select().from(itemPurchasePublications)).toHaveLength(0);
    expect(await deps.db.select().from(schema.votes).where(eq(schema.votes.spaceId, spaceId))).toHaveLength(
      0,
    );

    await deps.db.update(items).set({ price: 500 }).where(eq(items.itemKey, itemKey));
    const result = await createSpacePurchase(deps, admin, spaceId, "test-purchase", { itemKey });
    expect(result.purchase.price).toBe(500);
    expect(result.spaceItem).toMatchObject({
      stored: true,
      tx: null,
      ty: null,
      zoneId: null,
      placedBy: admin,
    });
  } finally {
    await deps.db.update(items).set({ price: 100 }).where(eq(items.itemKey, itemKey));
  }
});

test("same-key replays and concurrent spending serialize under the fund lock", async () => {
  const { owner, spaceId } = await fundedSpace("shop_concurrent", 100);
  const anotherSpace = await makeSpace(deps.db, owner);
  const buy = (key: string) => createSpacePurchase(deps, owner, spaceId, key, { itemKey: "whiteboard" });
  const [first, replay] = await Promise.all([buy("test-dupe-key"), buy("test-dupe-key")]);
  expect(replay).toEqual(first);
  expect((await getFund(deps, owner, spaceId)).balance).toBe(0);
  expect((await getFund(deps, owner, spaceId)).totalContributed).toBe(0);
  await expect(buy("test-other-key")).rejects.toMatchObject({ code: "insufficient_funds" });
  await expect(
    createSpacePurchase(deps, owner, anotherSpace, "test-dupe-key", { itemKey: "whiteboard" }),
  ).rejects.toMatchObject({ code: "idempotency_conflict" });
  await expect(
    createSpacePurchase(deps, owner, spaceId, "test-dupe-key", { itemKey: "radio" }),
  ).rejects.toMatchObject({ code: "idempotency_conflict" });

  const contender = await fundedSpace("shop_contender", 100);
  const attempts = await Promise.allSettled(
    ["test-spend-one", "test-spend-two"].map((key) =>
      createSpacePurchase(deps, contender.owner, contender.spaceId, key, { itemKey: "whiteboard" }),
    ),
  );
  expect(attempts.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
  const failure = attempts.find((result) => result.status === "rejected");
  expect(failure?.reason).toMatchObject({ code: "insufficient_funds" });
});

test("outer rollback removes the purchase and its pending publication", async () => {
  const { owner, spaceId } = await fundedSpace("shop_rollback", 100);
  const key = "test-rollback";
  await expect(
    deps.db.transaction(async (tx) => {
      await createSpacePurchase({ db: tx }, owner, spaceId, key, { itemKey: "whiteboard" });
      throw new Error("HTTP receipt failed");
    }),
  ).rejects.toThrow("HTTP receipt failed");
  expect((await getFund(deps, owner, spaceId)).balance).toBe(100);
  expect(await deps.db.select().from(spaceItems).where(eq(spaceItems.spaceId, spaceId))).toHaveLength(0);
  expect(
    await deps.db
      .select()
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.reason, "purchase"), eq(ledgerEntries.actorId, owner))),
  ).toHaveLength(0);
  const result = await createSpacePurchase(deps, owner, spaceId, key, { itemKey: "whiteboard" });
  expect(
    await deps.db
      .select()
      .from(itemPurchasePublications)
      .where(eq(itemPurchasePublications.ledgerEntryId, result.purchase.purchaseId)),
  ).toHaveLength(1);
});

test("a failed item insert rolls back the debit and allows retry with the same key", async () => {
  const { owner, spaceId } = await fundedSpace("shop_item_insert", 100);
  await deps.db.execute(sql`ALTER TABLE space_items ADD CONSTRAINT test_reject_new_stored_whiteboard
    CHECK (item_key <> 'whiteboard' OR stored_at IS NULL) NOT VALID`);
  try {
    await expect(
      createSpacePurchase(deps, owner, spaceId, "test-item-insert", { itemKey: "whiteboard" }),
    ).rejects.toMatchObject({ cause: { errno: "23514" } });
    expect((await getFund(deps, owner, spaceId)).balance).toBe(100);
    expect(await deps.db.select().from(spaceItems).where(eq(spaceItems.spaceId, spaceId))).toHaveLength(0);
  } finally {
    await deps.db.execute(sql`ALTER TABLE space_items DROP CONSTRAINT test_reject_new_stored_whiteboard`);
  }
  const result = await createSpacePurchase(deps, owner, spaceId, "test-item-insert", {
    itemKey: "whiteboard",
  });
  expect(result.spaceItem?.stored).toBe(true);
  expect((await getFund(deps, owner, spaceId)).balance).toBe(0);
});

test("publisher resumes an acknowledged item event and sends the current purchase wallet event to its space", async () => {
  const { owner, spaceId } = await fundedSpace("shop_publish", 100);
  const bought = await createSpacePurchase(deps, owner, spaceId, "test-publish", {
    itemKey: "whiteboard",
  });
  const bus = new MemoryEventBus();
  const events: BusEvent[] = [];
  const subscription = await bus.subscribe({ group: "purchases", consumer: "test" }, async (event) => {
    if (event.spaceId === spaceId) events.push(event);
  });
  const publisher = { db: deps.db, eventBus: bus, logger: { info() {}, warn() {}, error() {} } };
  try {
    await publishWalletChanges(publisher);
    expect(await deps.db.select().from(walletChanges)).toHaveLength(0);
    expect(events).toHaveLength(0);
    await publishSpacePurchases({
      ...publisher,
      eventBus: {
        subscribe: bus.subscribe.bind(bus),
        async publish(event, opts) {
          await bus.publish(event, opts);
          if (event.type === "item.purchased") throw new Error("Lost acknowledgement");
        },
      },
    });
    expect(
      await deps.db
        .select()
        .from(itemPurchasePublications)
        .where(eq(itemPurchasePublications.ledgerEntryId, bought.purchase.purchaseId)),
    ).toHaveLength(1);
    await publishSpacePurchases(publisher);
    await publishSpacePurchases(publisher);
    expect(events.map(({ type }) => type)).toEqual(["item.purchased", "wallet.changed"]);
    expect(events[0]?.data).toMatchObject({
      purchaseId: bought.purchase.purchaseId,
      spaceItemId: bought.purchase.spaceItemId,
    });
    expect(events[1]?.data).toMatchObject({ ownerId: spaceId, delta: -100, balance: 0 });
    expect(
      await deps.db
        .select()
        .from(itemPurchasePublications)
        .where(eq(itemPurchasePublications.ledgerEntryId, bought.purchase.purchaseId)),
    ).toHaveLength(0);
  } finally {
    await subscription.stop();
  }
});
