/**
 * grantReward: split from spec/02 §3.4 (fund share = floor((20x + 50) / 100), XP = x), idempotency.
 * Real Postgres, suffix `economy_rewards`.
 */
import { describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { findUnbalancedWallets, grantReward } from "#src/index.ts";
import { schema } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_rewards");
const uid = () => Bun.randomUUIDv7();

/** Balances of the user's wallets and of the space fund, keyed `user:coin`, `user:xp`, `space:coin`. */
async function balances(userId: string, spaceId: string | null) {
  const cond = spaceId ? sql`user_id = ${userId} OR space_id = ${spaceId}` : sql`user_id = ${userId}`;
  const ws = await deps.db.select().from(schema.wallets).where(cond);
  return Object.fromEntries(ws.map((w) => [`${w.ownerKind}:${w.currency}`, w.balance]));
}

describe("grantReward", () => {
  // x -> [user, fund] from spec/02 §3.4: 2 -> 0, 3 -> 1, 15 -> 3 (fund share, half up); XP = x
  test.each([
    [15, 12, 3],
    [3, 2, 1],
    [2, 2, 0],
  ])("in a space: %d coins gives user %d, fund %d, XP %d", async (coins, user, fund) => {
    const a = await makeUser(deps.db, "rw");
    const spaceId = await makeSpace(deps.db, a);
    const r = await grantReward(deps, {
      userId: a,
      spaceId,
      reason: "gathering",
      coins,
      xp: coins,
      idempotencyKey: `gathering:${uid()}:${a}`,
    });
    expect(r).toEqual({ userCoins: user, fundCoins: fund, xp: coins, replayed: false });
    const bal = await balances(a, spaceId);
    expect(bal["user:coin"]).toBe(user);
    expect(bal["user:xp"]).toBe(coins);
    expect(bal["space:coin"] ?? 0).toBe(fund);
    expect((await findUnbalancedWallets(deps)).length).toBe(0);
  });

  test("ledger rows: :user, :fund (fund_share), :xp keys", async () => {
    const a = await makeUser(deps.db, "rw");
    const spaceId = await makeSpace(deps.db, a);
    const key = `gathering:${uid()}:${a}`;
    await grantReward(deps, {
      userId: a,
      spaceId,
      reason: "gathering",
      coins: 15,
      xp: 15,
      idempotencyKey: key,
    });
    const rows = await deps.db
      .select()
      .from(schema.ledgerEntries)
      .where(sql`${schema.ledgerEntries.idempotencyKey} LIKE ${`${key}:%`}`);
    const by = Object.fromEntries(rows.map((e) => [e.idempotencyKey, [e.reason, e.delta]]));
    expect(by).toEqual({
      [`${key}:user`]: ["gathering", 12],
      [`${key}:fund`]: ["fund_share", 3],
      [`${key}:xp`]: ["gathering", 15],
    });
  });

  test("no space: everything to the user, fund 0", async () => {
    const a = await makeUser(deps.db, "rw");
    const r = await grantReward(deps, {
      userId: a,
      spaceId: null,
      reason: "gathering",
      coins: 15,
      xp: 15,
      idempotencyKey: `gathering:${uid()}:${a}`,
    });
    expect(r).toEqual({ userCoins: 15, fundCoins: 0, xp: 15, replayed: false });
    expect(await balances(a, null)).toEqual({ "user:coin": 15, "user:xp": 15 });
    const fundRows = await deps.db
      .select()
      .from(schema.ledgerEntries)
      .where(eq(schema.ledgerEntries.reason, "fund_share"));
    expect(fundRows.filter((e) => e.actorId === a).length).toBe(0);
  });

  test("replaying the same key changes nothing", async () => {
    const a = await makeUser(deps.db, "rw");
    const spaceId = await makeSpace(deps.db, a);
    const input = {
      userId: a,
      spaceId,
      reason: "gathering" as const,
      coins: 15,
      xp: 15,
      idempotencyKey: `gathering:${uid()}:${a}`,
    };
    const first = await grantReward(deps, input);
    const again = await grantReward(deps, input);
    expect(first.replayed).toBe(false);
    expect(again).toEqual({ ...first, replayed: true });
    expect(await balances(a, spaceId)).toEqual({ "user:coin": 12, "user:xp": 15, "space:coin": 3 });
  });

  test("concurrent calls with one key: one applies", async () => {
    const a = await makeUser(deps.db, "rw");
    const spaceId = await makeSpace(deps.db, a);
    const input = {
      userId: a,
      spaceId,
      reason: "gathering" as const,
      coins: 15,
      xp: 15,
      idempotencyKey: `gathering:${uid()}:${a}`,
    };
    const [x, y] = await Promise.all([grantReward(deps, input), grantReward(deps, input)]);
    expect([x.replayed, y.replayed].sort()).toEqual([false, true]);
    expect(await balances(a, spaceId)).toEqual({ "user:coin": 12, "user:xp": 15, "space:coin": 3 });
    expect((await findUnbalancedWallets(deps)).length).toBe(0);
  });
});
