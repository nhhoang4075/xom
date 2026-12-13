import { beforeAll, describe, expect, test } from "bun:test";
import type { BusEvent } from "@xom/protocol/bus";
import { and, eq } from "drizzle-orm";
import { adjustWallet, findUnbalancedWallets, purchaseWearable } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeUser, seedTestItems } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, codeOf } = useServices("economy_wearable_purchase");
const key = () => `createUserPurchase:test:${Bun.randomUUIDv7()}`;

beforeAll(async () => {
  await seedTestItems(deps.db);
  const wearable = { kind: "wearable" as const, layer: "hair" as const };
  await deps.db
    .insert(schema.items)
    .values([
      { ...wearable, itemKey: "test_hair_a", name: "Tóc thử A", price: 50 },
      { ...wearable, itemKey: "test_hair_b", name: "Tóc thử B", price: 50 },
      { ...wearable, itemKey: "test_hair_free", name: "Tóc thử miễn phí", price: 0 },
      { ...wearable, itemKey: "test_hair_old", name: "Tóc thử cũ", price: 50, retiredAt: new Date() },
    ])
    .onConflictDoNothing();
});

async function buyer(coins: number) {
  const userId = await makeUser(deps.db, "wear");
  await adjustWallet(deps, {
    owner: { userId },
    currency: "coin",
    delta: coins,
    idempotencyKey: `seed:${userId}`,
  });
  return userId;
}

function recording() {
  const published: BusEvent[] = [];
  const eventBus = { ...deps.eventBus, publish: async (event: BusEvent) => void published.push(event) };
  return { deps: { ...deps, eventBus }, published };
}

async function balanceOf(userId: string) {
  const [row] = await deps.db
    .select({ balance: schema.wallets.balance })
    .from(schema.wallets)
    .where(and(eq(schema.wallets.userId, userId), eq(schema.wallets.currency, "coin")));
  return row?.balance;
}

async function ownedBy(userId: string) {
  const rows = await deps.db
    .select({ itemKey: schema.userItems.itemKey, ledgerEntryId: schema.userItems.ledgerEntryId })
    .from(schema.userItems)
    .where(eq(schema.userItems.userId, userId));
  return rows;
}

describe("purchaseWearable (personal Xu)", () => {
  test("buying a 50 Xu style with 80 Xu leaves 30, writes one ledger row and one owned style, and a replay charges nothing", async () => {
    const userId = await buyer(80);
    const { deps: recorded, published } = recording();
    const input = { userId, itemKey: "test_hair_a", idempotencyKey: key() };
    const first = await purchaseWearable(recorded, input);
    const again = await purchaseWearable(recorded, input);

    expect(first).toMatchObject({
      itemKey: "test_hair_a",
      walletOwner: "user",
      price: 50,
      spaceItemId: null,
      buyer: { userId },
    });
    expect(again).toEqual(first);
    expect(await balanceOf(userId)).toBe(30);
    expect(await ownedBy(userId)).toEqual([{ itemKey: "test_hair_a", ledgerEntryId: first.purchaseId }]);
    const [entry] = await deps.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.id, first.purchaseId));
    expect(entry).toMatchObject({
      delta: -50,
      balanceAfter: 30,
      reason: "purchase",
      refKind: "user_item",
      refId: first.userItemId,
      actorId: userId,
    });
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      type: "wallet.changed",
      spaceId: null,
      data: { owner: "user", ownerId: userId, currency: "coin", balance: 30, delta: -50, reason: "purchase" },
    });
  });

  test("two purchases of different styles at once with 80 Xu: one succeeds, the other is insufficient_funds", async () => {
    const userId = await buyer(80);
    const codes = await Promise.all([
      codeOf(purchaseWearable(deps, { userId, itemKey: "test_hair_a", idempotencyKey: key() })),
      codeOf(purchaseWearable(deps, { userId, itemKey: "test_hair_b", idempotencyKey: key() })),
    ]);
    expect(codes.sort()).toEqual(["insufficient_funds", "no error"]);
    expect(await balanceOf(userId)).toBe(30);
    expect(await ownedBy(userId)).toHaveLength(1);
  });

  test("two purchases of the same style with different keys: one charge, the other is a conflict", async () => {
    const userId = await buyer(200);
    const codes = await Promise.all([
      codeOf(purchaseWearable(deps, { userId, itemKey: "test_hair_a", idempotencyKey: key() })),
      codeOf(purchaseWearable(deps, { userId, itemKey: "test_hair_a", idempotencyKey: key() })),
    ]);
    expect(codes.sort()).toEqual(["conflict", "no error"]);
    expect(await balanceOf(userId)).toBe(150);
  });

  test("insufficient_funds reports the balance and the price", async () => {
    const userId = await buyer(20);
    const error = await purchaseWearable(deps, {
      userId,
      itemKey: "test_hair_a",
      idempotencyKey: key(),
    }).catch((e: unknown) => e);
    expect(error).toMatchObject({ code: "insufficient_funds", details: { balance: 20, price: 50 } });
  });

  test("a free, retired, unknown or furniture item changes nothing", async () => {
    const userId = await buyer(500);
    const { deps: recorded, published } = recording();
    const buy = (itemKey: string) =>
      codeOf(purchaseWearable(recorded, { userId, itemKey, idempotencyKey: key() }));
    expect(await buy("test_hair_free")).toBe("conflict");
    expect(await buy("test_hair_old")).toBe("conflict");
    expect(await buy("no_such_item")).toBe("not_found");
    expect(await buy("shelf")).toBe("not_found");
    expect(await balanceOf(userId)).toBe(500);
    expect(await ownedBy(userId)).toEqual([]);
    expect(published).toEqual([]);
  });

  test("every wallet still matches its ledger", async () => {
    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });
});
