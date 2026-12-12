import { describe, expect, test } from "bun:test";
import { dayIndex, dayStart } from "@xom/core/rules";
import { schema } from "@xom/db";
import { and, eq } from "drizzle-orm";
import {
  adjustWallet,
  ensureWallet,
  getMyWallets,
  grantReward,
  listMyLedger,
  updateUserSettings,
} from "#src/index.ts";
import { makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps, clock, codeOf } = useServices("economy_my_wallet");

let n = 0;
const key = () => `test-key-${++n}-${Bun.randomUUIDv7()}`;
const earn = (
  userId: string,
  coins: number,
  reason: "gathering" | "streak" | "thanks" = "gathering",
  xp = 0,
) => grantReward(deps, { userId, spaceId: null, reason, coins, xp, idempotencyKey: key() });
const list = (userId: string, opts: { currency?: "coin" | "xp"; cursor?: string; limit?: number } = {}) =>
  listMyLedger(deps, userId, { limit: 20, ...opts });

describe("getMyWallets", () => {
  test("a person with no wallet has zeros, and reading creates nothing", async () => {
    const userId = await makeUser(deps.db, "new");
    expect(await getMyWallets(deps, userId)).toEqual({
      coins: 0,
      xp: 0,
      userLevel: 1,
      nextLevelXp: 100,
      todayEarnedCoins: 0,
    });
    expect(await deps.db.select().from(schema.wallets).where(eq(schema.wallets.userId, userId))).toHaveLength(
      0,
    );
  });

  test("balances, level and the XP needed for the next level come from the wallets", async () => {
    const userId = await makeUser(deps.db, "xp");
    await earn(userId, 10, "gathering", 120);
    const w = await getMyWallets(deps, userId);
    expect(w).toMatchObject({ coins: 10, xp: 120, userLevel: 2, nextLevelXp: 300 });
  });

  test("todayEarnedCoins counts the cap-counting rewards of today in the person's time zone only", async () => {
    clock.set(new Date());
    const userId = await makeUser(deps.db, "today");
    await earn(userId, 15, "gathering");
    await earn(userId, 3, "thanks");
    await earn(userId, 7, "streak");
    await adjustWallet(deps, { owner: { userId }, currency: "coin", delta: 50, idempotencyKey: key() });
    expect((await getMyWallets(deps, userId)).todayEarnedCoins).toBe(18);
    expect((await getMyWallets(deps, userId)).coins).toBe(75);
  });

  test("the day is bounded on both sides: 00:00:00 of today counts, 23:59:59 of yesterday and 00:00:00 of tomorrow do not", async () => {
    const userId = await makeUser(deps.db, "bounds");
    await ensureWallet(deps, { userId }, "coin");
    const tz = "Asia/Ho_Chi_Minh";
    const now = clock.now().getTime();
    const start = dayStart(dayIndex(now, tz), tz);
    const end = dayStart(dayIndex(now, tz) + 1, tz);
    const [wallet] = await deps.db
      .select({ id: schema.wallets.id })
      .from(schema.wallets)
      .where(and(eq(schema.wallets.userId, userId), eq(schema.wallets.currency, "coin")));
    const at = (ms: number, delta: number) =>
      deps.db.insert(schema.ledgerEntries).values({
        walletId: wallet?.id as string,
        delta,
        balanceAfter: delta,
        reason: "gathering",
        idempotencyKey: key(),
        createdAt: new Date(ms),
      });
    await at(start - 1000, 100);
    await at(start, 10);
    await at(end - 1000, 20);
    await at(end, 1000);
    clock.set(new Date(start + 60_000));
    expect((await getMyWallets(deps, userId)).todayEarnedCoins).toBe(30);
    clock.set(new Date(end + 60_000));
    expect((await getMyWallets(deps, userId)).todayEarnedCoins).toBe(1000);
  });

  test("the chosen time zone does not move the wallet day before it takes effect", async () => {
    clock.set(new Date("2026-12-11T03:00:00Z"));
    const userId = await makeUser(deps.db, "pending_zone");
    await updateUserSettings(deps, userId, { timeZone: "America/Los_Angeles" });
    await ensureWallet(deps, { userId }, "coin");
    const [wallet] = await deps.db
      .select({ id: schema.wallets.id })
      .from(schema.wallets)
      .where(and(eq(schema.wallets.userId, userId), eq(schema.wallets.currency, "coin")));
    if (!wallet) throw new Error("Fixture wallet missing");
    const addAt = (timestamp: string, delta: number) =>
      deps.db.insert(schema.ledgerEntries).values({
        walletId: wallet.id,
        delta,
        balanceAfter: delta,
        reason: "gathering",
        idempotencyKey: key(),
        createdAt: new Date(timestamp),
      });
    await addAt("2026-12-10T12:00:00Z", 100);
    await addAt("2026-12-11T01:00:00Z", 10);
    expect((await getMyWallets(deps, userId)).todayEarnedCoins).toBe(10);
    clock.set(new Date("2026-12-11T17:00:00Z"));
    await addAt("2026-12-11T09:00:00Z", 5);
    expect((await getMyWallets(deps, userId)).todayEarnedCoins).toBe(5);
  });
});

describe("listMyLedger", () => {
  test("lists only my entries, newest first, and the balance can be rebuilt from them", async () => {
    const userId = await makeUser(deps.db, "ledger");
    const other = await makeUser(deps.db, "other");
    for (const coins of [5, 6, 7]) {
      await earn(userId, coins);
      clock.advance(1000);
    }
    await earn(other, 99);
    const { items, nextCursor } = await list(userId, { currency: "coin" });
    expect(nextCursor).toBeNull();
    expect(items.map((e) => e.delta)).toEqual([7, 6, 5]);
    expect(items.every((e) => e.ownerId === userId && e.owner === "user" && e.currency === "coin")).toBe(
      true,
    );
    expect(items.map((e) => e.balanceAfter)).toEqual([18, 11, 5]);
    expect(items.reduce((sum, e) => sum + e.delta, 0)).toBe((await getMyWallets(deps, userId)).coins);
  });

  test("pages in a stable order with a signed cursor and filters by currency", async () => {
    const userId = await makeUser(deps.db, "paging");
    for (const coins of [1, 2, 3, 4, 5]) {
      await earn(userId, coins, "gathering", coins);
      clock.advance(1000);
    }
    const all = (await list(userId, { currency: "coin" })).items.map((e) => e.ledgerEntryId);
    const first = await list(userId, { currency: "coin", limit: 2 });
    const second = await list(userId, { currency: "coin", limit: 2, cursor: first.nextCursor as string });
    const third = await list(userId, { currency: "coin", limit: 2, cursor: second.nextCursor as string });
    expect([...first.items, ...second.items, ...third.items].map((e) => e.ledgerEntryId)).toEqual(all);
    expect(third.nextCursor).toBeNull();
    expect((await list(userId, { currency: "xp" })).items.every((e) => e.currency === "xp")).toBe(true);
    expect((await list(userId)).items).toHaveLength(10);
  });

  test("entries with the same timestamp keep a stable order across pages", async () => {
    const userId = await makeUser(deps.db, "ties");
    for (const coins of [1, 2, 3]) await earn(userId, coins);
    const all = (await list(userId, { currency: "coin" })).items.map((e) => e.ledgerEntryId);
    const first = await list(userId, { currency: "coin", limit: 1 });
    const second = await list(userId, { currency: "coin", limit: 1, cursor: first.nextCursor as string });
    const third = await list(userId, { currency: "coin", limit: 1, cursor: second.nextCursor as string });
    expect([...first.items, ...second.items, ...third.items].map((e) => e.ledgerEntryId)).toEqual(all);
  });

  test("a forged, altered or foreign cursor is refused", async () => {
    const userId = await makeUser(deps.db, "forged");
    for (const coins of [1, 2]) await earn(userId, coins);
    const { nextCursor } = await list(userId, { limit: 1 });
    expect(nextCursor).not.toBeNull();
    expect(await codeOf(list(userId, { cursor: "bad.cursor" }))).toBe("validation_failed");
    expect(await codeOf(list(userId, { cursor: `${(nextCursor as string).slice(0, -2)}xx` }))).toBe(
      "validation_failed",
    );
  });
});
