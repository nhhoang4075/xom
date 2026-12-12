import { describe, expect, test } from "bun:test";
import { schema } from "@xom/db";
import { and, eq, sql } from "drizzle-orm";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import {
  adjustWallet,
  contributeToFund,
  ensureWallet,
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

    await deps.db.transaction(async (tx) => {
      const walletId = await walletIdOf(tx, { spaceId }, "coin");
      const wallet = (await lockWallets(tx, [walletId])).get(walletId)!;
      await post(tx, wallet, {
        delta: 100,
        reason: "refund",
        idempotencyKey: `refund-fund-${spaceId}`,
      });
    });
    expect(await getFund(deps, member, spaceId)).toEqual({
      balance: 1200,
      totalContributed: 1500,
      spaceLevel: 2,
      nextLevelAt: 5000,
    });

    const level3 = await contributeToFund(deps, member, spaceId, {
      amount: 3500,
      idempotencyKey: "contrib-key-0002",
    });
    expect(level3).toEqual({
      balance: 4700,
      totalContributed: 5000,
      spaceLevel: 3,
      nextLevelAt: 12_000,
    });

    const level4 = await contributeToFund(deps, member, spaceId, {
      amount: 7000,
      idempotencyKey: "contrib-key-0003",
    });
    expect(level4).toEqual({
      balance: 11_700,
      totalContributed: 12_000,
      spaceLevel: 4,
      nextLevelAt: null,
    });

    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });

  test("total contributions can exceed a signed 32-bit integer after the fund spends Xu", async () => {
    const owner = await makeUser(deps.db, "largefund");
    const spaceId = await makeSpace(deps.db, owner);
    await ensureWallet(deps, { spaceId }, "coin");
    await deps.db.transaction(async (tx) => {
      const walletId = await walletIdOf(tx, { spaceId }, "coin");
      const wallet = (await lockWallets(tx, [walletId])).get(walletId)!;
      await post(tx, wallet, {
        delta: 2_147_483_647,
        reason: "fund_share",
        idempotencyKey: `large-fund-share-${spaceId}`,
      });
    });
    await adjustWallet(deps, {
      owner: { spaceId },
      currency: "coin",
      delta: -2_147_483_647,
      idempotencyKey: `large-fund-spend-${spaceId}`,
    });
    await adjustWallet(deps, {
      owner: { userId: owner },
      currency: "coin",
      delta: 1,
      idempotencyKey: `large-fund-seed-${owner}`,
    });

    const contribution = await contributeToFund(deps, owner, spaceId, {
      amount: 1,
      idempotencyKey: "large-fund-contribution",
    });
    expect(contribution).toEqual({
      balance: 1,
      totalContributed: 2_147_483_648,
      spaceLevel: 4,
      nextLevelAt: null,
    });
    expect(await getFund(deps, owner, spaceId)).toEqual(contribution);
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
    const guard = await deps.db
      .select({ delta: s.ledgerEntries.delta, refId: s.ledgerEntries.refId })
      .from(s.ledgerEntries)
      .where(eq(s.ledgerEntries.idempotencyKey, `contributeToFund:${owner}:same-contrib-key-1`));
    expect(guard).toEqual([{ delta: -200, refId: spaceId }]);
    expect(await findUnbalancedWallets(deps)).toEqual([]);
  });

  test("concurrent distinct contributions cannot overdraw the same wallet", async () => {
    const owner = await makeUser(deps.db, "overdrawowner");
    const firstSpace = await makeSpace(deps.db, owner);
    const secondSpace = await makeSpace(deps.db, owner);
    await adjustWallet(deps, {
      owner: { userId: owner },
      currency: "coin",
      delta: 100,
      idempotencyKey: `seed-race-${owner}`,
    });
    const results = await Promise.all(
      [firstSpace, secondSpace].map(async (spaceId, index) => {
        try {
          const fund = await contributeToFund(deps, owner, spaceId, {
            amount: 70,
            idempotencyKey: `overdraw-race-${index}`,
          });
          return { balance: fund.balance };
        } catch (error) {
          expect(error).toMatchObject({ code: "insufficient_funds", details: { balance: 30, required: 70 } });
          return { balance: 0 };
        }
      }),
    );
    expect(results.map(({ balance }) => balance).sort((a, b) => a - b)).toEqual([0, 70]);
    const [personalWallet] = await deps.db
      .select({ balance: s.wallets.balance })
      .from(s.wallets)
      .where(and(eq(s.wallets.userId, owner), eq(s.wallets.currency, "coin")));
    expect(personalWallet?.balance).toBe(30);
    const [firstFund, secondFund] = await Promise.all([
      getFund(deps, owner, firstSpace),
      getFund(deps, owner, secondSpace),
    ]);
    expect([firstFund.balance, secondFund.balance]).toEqual(results.map(({ balance }) => balance));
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

  test("members see contribution details in the fund ledger, guests and outsiders cannot view it", async () => {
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

    await contributeToFund(deps, member, spaceId, {
      amount: 10,
      idempotencyKey: "led-contrib-key-1",
    });
    const ledger = await listFundLedger(deps, member, spaceId, { limit: 2 });
    expect(ledger.items).toMatchObject([
      {
        owner: "space",
        ownerId: spaceId,
        currency: "coin",
        reason: "fund_contribution",
        actor: { userId: member },
        ref: { kind: "space", id: spaceId },
      },
    ]);
    expect(ledger.nextCursor).toBeNull();

    await expect(listFundLedger(deps, guest, spaceId, { limit: 10 })).rejects.toMatchObject({
      code: "forbidden",
    });
    await expect(listFundLedger(deps, outsider, spaceId, { limit: 10 })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  test("fund ledger sorts by microseconds and breaks timestamp ties by descending id", async () => {
    const owner = await makeUser(deps.db, "ledgerprecision");
    const spaceId = await makeSpace(deps.db, owner);
    const entryIds = [
      "0198a000-0000-7000-8000-000000000002",
      "0198a000-0000-7000-8000-000000000003",
      "0198a000-0000-7000-8000-000000000004",
      "0198a000-0000-7000-8000-000000000001",
    ] as const;
    const timestamps = [
      "2026-10-02T00:00:00.123100Z",
      "2026-10-02T00:00:00.123200Z",
      "2026-10-02T00:00:00.123200Z",
      "2026-10-02T00:00:00.123300Z",
    ] as const;
    await deps.db.transaction(async (tx) => {
      const [wallet] = await tx
        .insert(s.wallets)
        .values({ spaceId, ownerKind: "space", currency: "coin", balance: 60 })
        .returning({ id: s.wallets.id });
      await tx.insert(s.ledgerEntries).values(
        (
          [
            { delta: 10, balanceAfter: 10, reason: "adjustment" },
            { delta: 20, balanceAfter: 30, reason: "refund" },
            { delta: 70, balanceAfter: 100, reason: "adjustment" },
            { delta: -40, balanceAfter: 60, reason: "purchase" },
          ] as const
        ).map((entry, index) => ({
          ...entry,
          id: entryIds[index],
          walletId: wallet!.id,
          idempotencyKey: `precision-${spaceId}-${index}`,
          actorId: owner,
          createdAt: sql`${timestamps[index]}::timestamptz`,
        })),
      );
    });

    const newest = await listFundLedger(deps, owner, spaceId, { limit: 2 });
    expect(newest.items.map(({ ledgerEntryId }) => ledgerEntryId)).toEqual([entryIds[3], entryIds[2]]);
    expect(newest.items[0]).toMatchObject({
      delta: -40,
      balanceAfter: 60,
      reason: "purchase",
      actor: { userId: owner },
      createdAt: expect.stringMatching(/^2026-10-02T00:00:00\.123\d*Z$/),
    });
    expect(newest.nextCursor).toBeTruthy();
    const oldest = await listFundLedger(deps, owner, spaceId, { cursor: newest.nextCursor!, limit: 2 });
    expect(oldest.items.map(({ ledgerEntryId }) => ledgerEntryId)).toEqual([entryIds[1], entryIds[0]]);
    expect(oldest.nextCursor).toBeNull();
    await expect(
      listFundLedger(deps, owner, spaceId, { cursor: `${newest.nextCursor}x`, limit: 2 }),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });
});
