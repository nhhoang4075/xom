/** purchaseSpaceItem: lock, idempotency, storage, overdraw. Real Postgres, suffix `economy_purchase`. */
import { beforeAll, describe, expect, test } from "bun:test";
import { eq } from "drizzle-orm";
import {
  adjustWallet,
  findUnbalancedWallets,
  InsufficientFundsError,
  purchaseSpaceItem,
} from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser, seedTestItems } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_purchase");
const uid = () => Bun.randomUUIDv7();

beforeAll(async () => {
  await seedTestItems(deps.db);
});

async function fundedSpace(coins: number) {
  const a = await makeUser(deps.db, "buy");
  const spaceId = await makeSpace(deps.db, a);
  await adjustWallet(deps, {
    owner: { spaceId },
    currency: "coin",
    delta: coins,
    idempotencyKey: `seed:${spaceId}`,
  });
  return { a, spaceId };
}

describe("purchase (space fund)", () => {
  test("same idempotency key twice charges once", async () => {
    const { a, spaceId } = await fundedSpace(400);
    const input = {
      spaceId,
      itemKey: "shelf",
      buyerId: a,
      idempotencyKey: uid(),
      placement: { tx: 3, ty: 4 },
    };
    const first = await purchaseSpaceItem(deps, input);
    const second = await purchaseSpaceItem(deps, input);
    expect(first.replayed).toBe(false);
    expect(second).toEqual({ ...first, replayed: true });
    expect(first.balance).toBe(250);
    const items = await deps.db
      .select()
      .from(schema.spaceItems)
      .where(eq(schema.spaceItems.spaceId, spaceId));
    expect(items.length).toBe(1);
  });

  test("no placement: item goes to storage", async () => {
    const { a, spaceId } = await fundedSpace(400);
    const r = await purchaseSpaceItem(deps, { spaceId, itemKey: "shelf", buyerId: a, idempotencyKey: uid() });
    const [row] = await deps.db
      .select()
      .from(schema.spaceItems)
      .where(eq(schema.spaceItems.id, r.spaceItemId));
    expect(row?.storedAt).not.toBeNull();
    expect(row?.tx).toBeNull();
  });

  test("concurrent requests with the same key: one charge", async () => {
    const { a, spaceId } = await fundedSpace(1000);
    const input = {
      spaceId,
      itemKey: "shelf",
      buyerId: a,
      idempotencyKey: uid(),
      placement: { tx: 1, ty: 1 },
    };
    const results = await Promise.all(Array.from({ length: 5 }, () => purchaseSpaceItem(deps, input)));
    expect(results.filter((r) => !r.replayed).length).toBe(1);
    const [w] = await deps.db.select().from(schema.wallets).where(eq(schema.wallets.spaceId, spaceId));
    expect(w?.balance).toBe(850);
  });

  test("concurrent different purchases never overdraw", async () => {
    const { a, spaceId } = await fundedSpace(400);
    // projector 300 each, fund 400: exactly one succeeds
    const settled = await Promise.allSettled(
      [0, 1].map((i) =>
        purchaseSpaceItem(deps, {
          spaceId,
          itemKey: "projector",
          buyerId: a,
          idempotencyKey: uid(),
          placement: { tx: i, ty: 0 },
        }),
      ),
    );
    expect(settled.filter((r) => r.status === "fulfilled").length).toBe(1);
    const rejected = settled.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(InsufficientFundsError);
    const [w] = await deps.db.select().from(schema.wallets).where(eq(schema.wallets.spaceId, spaceId));
    expect(w?.balance).toBe(100);
    expect((await findUnbalancedWallets(deps)).length).toBe(0);
  });
});
