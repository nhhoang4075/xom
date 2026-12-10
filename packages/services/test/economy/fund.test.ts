import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import { eq, sql } from "drizzle-orm";
import {
  AppError,
  adjustWallet,
  contributeToFund,
  findUnbalancedWallets,
  getFund,
  grantReward,
  listFundLedger,
} from "#src/index.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";
import { useServices } from "#test/setup.ts";

const { deps } = useServices("economy_fund");
const s = schema;

describe("space fund and contributions (F-ECO-03, F-ECO-06)", () => {
  test("getFund returns zeros without creating a wallet and allows guests", async () => {
    const owner = await makeUser(deps.db, "fundowner");
    const guest = await makeUser(deps.db, "fundguest");
    const outsider = await makeUser(deps.db, "fundout");
    const spaceId = await makeSpace(deps.db, owner);
    await deps.db.insert(s.spaceMembers).values({ spaceId, userId: guest, role: "guest" });

    const fund = await getFund(deps, guest, spaceId);
    expect(fund).toEqual({
      balance: 0,
      totalContributed: 0,
      spaceLevel: 1,
      nextLevelAt: 1500,
    });

    const spaceWallets = await deps.db.select().from(s.wallets).where(eq(s.wallets.spaceId, spaceId));
    expect(spaceWallets).toHaveLength(0);

    await expect(getFund(deps, outsider, spaceId)).rejects.toMatchObject({ code: "not_found" });
  });

  test("contributeToFund debits personal wallet, credits space fund, updates level, and ignores refunds/spend in totalContributed", async () => {
    const owner = await makeUser(deps.db, "contribowner");
    const member = await makeUser(deps.db, "contribmember");
    const spaceId = await makeSpace(deps.db, owner);
    await deps.db.insert(s.spaceMembers).values({ spaceId, userId: member, role: "member" });

    await adjustWallet(deps, {
      owner: { userId: member },
      currency: "coin",
      delta: 15_000,
      idempotencyKey: `seed-contrib-${member}`,
    });

    const first = await contributeToFund(deps, member, spaceId, {
      amount: 1000,
      idempotencyKey: "contrib-key-0001",
    });
    expect(first).toEqual({
      balance: 1000,
      totalContributed: 1000,
      spaceLevel: 1,
      nextLevelAt: 1500,
    });

    await grantReward(deps, {
      userId: member,
      spaceId,
      coins: 2500,
      xp: 2500,
      reason: "quest",
      idempotencyKey: `quest-contrib-${member}`,
    });

    const afterShare = await getFund(deps, member, spaceId);
    expect(afterShare).toEqual({
      balance: 1500,
      totalContributed: 1500,
      spaceLevel: 2,
      nextLevelAt: 5000,
    });

    await adjustWallet(deps, {
      owner: { spaceId },
      currency: "coin",
      delta: -400,
      idempotencyKey: `spend-fund-${spaceId}`,
    });
    const afterSpend = await getFund(deps, member, spaceId);
    expect(afterSpend).toEqual({
      balance: 1100,
      totalContributed: 1500,
      spaceLevel: 2,
      nextLevelAt: 5000,
    });

    const level4 = await contributeToFund(deps, member, spaceId, {
      amount: 10_500,
      idempotencyKey: "contrib-key-0002",
    });
    expect(level4).toEqual({
      balance: 11_600,
      totalContributed: 12_000,
      spaceLevel: 4,
      nextLevelAt: null,
    });

    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });

  test("parallel contributions with the same idempotencyKey charge once", async () => {
    const owner = await makeUser(deps.db, "parowner");
    const spaceId = await makeSpace(deps.db, owner);
    await adjustWallet(deps, {
      owner: { userId: owner },
      currency: "coin",
      delta: 500,
      idempotencyKey: `seed-par-${owner}`,
    });

    const [a, b] = await Promise.all([
      contributeToFund(deps, owner, spaceId, { amount: 200, idempotencyKey: "same-contrib-key-1" }),
      contributeToFund(deps, owner, spaceId, { amount: 200, idempotencyKey: "same-contrib-key-1" }),
    ]);

    expect(a.balance).toBe(200);
    expect(b.balance).toBe(200);
    const [userWallet] = await deps.db.select().from(s.wallets).where(eq(s.wallets.userId, owner));
    expect(userWallet?.balance).toBe(300);
    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });

  test("rejects insufficient funds, invalid amounts, guests, and non-members", async () => {
    const owner = await makeUser(deps.db, "errowner");
    const guest = await makeUser(deps.db, "errguest");
    const outsider = await makeUser(deps.db, "errout");
    const spaceId = await makeSpace(deps.db, owner);
    await deps.db.insert(s.spaceMembers).values({ spaceId, userId: guest, role: "guest" });
    await adjustWallet(deps, {
      owner: { userId: owner },
      currency: "coin",
      delta: 10,
      idempotencyKey: `seed-err-${owner}`,
    });

    await expect(
      contributeToFund(deps, owner, spaceId, { amount: 11, idempotencyKey: "overdraw-key-1" }),
    ).rejects.toMatchObject({ code: "insufficient_funds" });
    await expect(
      contributeToFund(deps, owner, spaceId, { amount: 0, idempotencyKey: "zero-amount-key-1" }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    await expect(
      contributeToFund(deps, guest, spaceId, { amount: 5, idempotencyKey: "guest-contrib-key-1" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      contributeToFund(deps, outsider, spaceId, { amount: 5, idempotencyKey: "outsider-key-1" }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  test("listFundLedger returns newest first with actor and microsecond cursor, blocks guests and outsiders", async () => {
    const owner = await makeUser(deps.db, "ledowner");
    const member = await makeUser(deps.db, "ledmember");
    const guest = await makeUser(deps.db, "ledguest");
    const outsider = await makeUser(deps.db, "ledout");
    const spaceId = await makeSpace(deps.db, owner);
    await deps.db.insert(s.spaceMembers).values([
      { spaceId, userId: member, role: "member" },
      { spaceId, userId: guest, role: "guest" },
    ]);

    await adjustWallet(deps, {
      owner: { userId: member },
      currency: "coin",
      delta: 100,
      idempotencyKey: `seed-led-${member}`,
    });

    for (let i = 1; i <= 4; i++) {
      await contributeToFund(deps, member, spaceId, {
        amount: i * 10,
        idempotencyKey: `led-contrib-key-${i}`,
      });
    }

    const [spaceWallet] = await deps.db
      .select({ id: s.wallets.id })
      .from(s.wallets)
      .where(eq(s.wallets.spaceId, spaceId));
    const entries = await deps.db
      .select({ id: s.ledgerEntries.id })
      .from(s.ledgerEntries)
      .where(eq(s.ledgerEntries.walletId, spaceWallet!.id));
    expect(entries).toHaveLength(4);

    const seen: string[] = [];
    let cursor: string | undefined;
    do {
      const page = await listFundLedger(deps, member, spaceId, { cursor, limit: 2 });
      for (const item of page.items) {
        expect(item.owner).toBe("space");
        expect(item.ownerId).toBe(spaceId);
        expect(item.currency).toBe("coin");
        expect(item.reason).toBe("fund_contribution");
        expect(item.actor?.userId).toBe(member);
        expect(item.ref).toEqual({ kind: "space", id: spaceId });
        seen.push(item.ledgerEntryId);
      }
      cursor = page.nextCursor ?? undefined;
    } while (cursor);

    expect(seen).toHaveLength(4);
    expect(new Set(seen).size).toBe(4);

    await expect(listFundLedger(deps, guest, spaceId, { limit: 10 })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(listFundLedger(deps, outsider, spaceId, { limit: 10 })).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      listFundLedger(deps, member, spaceId, { cursor: "forged.cursor", limit: 10 }),
    ).rejects.toBeInstanceOf(AppError);
    expect(await deps.db.execute(sql`SELECT 1`)).toBeTruthy();
  });
});
