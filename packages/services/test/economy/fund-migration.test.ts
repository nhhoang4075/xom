import { afterAll, beforeAll, expect, test } from "bun:test";
import { copyFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { hasPhaseBFundSchema } from "@xom/db";
import { SQL } from "bun";
import { drizzle } from "drizzle-orm/bun-sql";
import { migrate } from "drizzle-orm/bun-sql/migrator";
import { readReward } from "#src/economy/rewards.ts";
import {
  getFund,
  grantReward,
  listFundLedger,
  readSpaceLevel,
  waitForPhaseBFundMigration,
} from "#src/index.ts";
import { createDb, dropDatabaseFor, runMigrationsFor } from "#test/db.ts";
import { makeSpace, makeUser } from "#test/fixtures.ts";

const database = "fund_migration";
const migrationFolder = new URL("../../../db/drizzle/", import.meta.url);
const target = "0030_phase_b_fund";
let scratch: string | undefined;
let databaseUrl: string;

beforeAll(async () => {
  const journal = (await Bun.file(new URL("meta/_journal.json", migrationFolder)).json()) as {
    entries: { tag: string }[];
  };
  const targetIndex = journal.entries.findIndex(({ tag }) => tag === target);
  expect(journal.entries[targetIndex - 1]?.tag).toBe("0029_premium_radio_discs");
  const folder = await mkdtemp(join(tmpdir(), "xom-fund-migration-"));
  scratch = folder;
  await mkdir(join(folder, "meta"));
  const entries = journal.entries.slice(0, targetIndex + 1);
  await Promise.all(
    entries.map(({ tag }) => copyFile(new URL(`${tag}.sql`, migrationFolder), join(folder, `${tag}.sql`))),
  );
  const journalPath = join(folder, "meta", "_journal.json");
  await Bun.write(journalPath, JSON.stringify({ ...journal, entries: entries.slice(0, -1) }));
  databaseUrl = await runMigrationsFor(database, async (url) => {
    const client = new SQL(url, { max: 1 });
    try {
      await migrate(drizzle({ client }), { migrationsFolder: folder });
    } finally {
      await client.close();
    }
  });
  await Bun.write(journalPath, JSON.stringify({ ...journal, entries }));
}, 15_000);

afterAll(async () => {
  await dropDatabaseFor(database);
  if (scratch) await rm(scratch, { recursive: true, force: true });
});

async function waitForLock(check: () => Promise<{ blocked: boolean }[]>, waitingFor: string) {
  const deadline = performance.now() + 5_000;
  while (performance.now() < deadline) {
    const [row] = await check();
    if (row?.blocked) return;
    await Bun.sleep(10);
  }
  throw new Error(`Timed out waiting for ${waitingFor}`);
}

function grantLegacyReward(
  client: SQL,
  walletIds: { coin: string; fund: string; xp: string },
  userId: string,
  key: string,
) {
  return client.begin(async (tx) => {
    const rows = await tx<{ id: string; balance: number; lifetime_earned: number }[]>`
      SELECT id, balance::int, lifetime_earned::int FROM wallets
      WHERE id IN (${walletIds.coin}, ${walletIds.fund}, ${walletIds.xp}) ORDER BY id FOR UPDATE`;
    const locked = new Map(rows.map((wallet) => [wallet.id, wallet]));
    const postings = [
      { walletId: walletIds.coin, delta: 12, reason: "gathering", key: `${key}:user` },
      { walletId: walletIds.fund, delta: 3, reason: "fund_share", key: `${key}:fund` },
      { walletId: walletIds.xp, delta: 15, reason: "gathering", key: `${key}:xp` },
    ];
    for (const { walletId, delta, reason, key } of postings) {
      const wallet = locked.get(walletId);
      if (!wallet) throw new Error(`Legacy reward wallet ${walletId} was not locked`);
      const balanceAfter = wallet.balance + delta;
      await tx`INSERT INTO ledger_entries (wallet_id, delta, balance_after, reason, idempotency_key, actor_id)
        VALUES (${walletId}, ${delta}, ${balanceAfter}, ${reason}, ${key}, ${reason === "fund_share" ? userId : null})`;
      await tx`UPDATE wallets SET balance = ${balanceAfter}, lifetime_earned = ${wallet.lifetime_earned + delta}
        WHERE id = ${walletId}`;
    }
  });
}

test("0030 backfills the fund while a legacy reward waits and preserves its ledger and replay", async () => {
  if (!scratch) throw new Error("Migration folder was not prepared");
  const current = createDb(databaseUrl);
  const migration = new SQL(databaseUrl, { max: 1 });
  const legacy = new SQL(databaseUrl, { max: 1 });
  const blocker = await current.client.reserve();
  const raw = current.client;
  const startup = new AbortController();
  let blockingMigration = false;
  let migrationWork: Promise<void> | undefined;
  let legacyWork: Promise<unknown> | undefined;
  let startupWork: Promise<void> | undefined;

  try {
    expect(await hasPhaseBFundSchema(current.db)).toBe(false);
    const userId = await makeUser(current.db, "fund_migration_owner");
    const spaceId = await makeSpace(current.db, userId);
    const historicalSpaceId = await makeSpace(current.db, userId);
    const walletIds = { coin: Bun.randomUUIDv7(), xp: Bun.randomUUIDv7(), fund: Bun.randomUUIDv7() };
    const { coin, xp, fund } = walletIds;
    const historicalFund = Bun.randomUUIDv7();
    await raw`INSERT INTO wallets (id, owner_kind, user_id, space_id, currency, balance, lifetime_earned)
      VALUES (${coin}, 'user', ${userId}, NULL, 'coin', 0, 0),
        (${xp}, 'user', ${userId}, NULL, 'xp', 0, 0),
        (${fund}, 'space', NULL, ${spaceId}, 'coin', 1514, 1514),
        (${historicalFund}, 'space', NULL, ${historicalSpaceId}, 'coin', 1500, 1500)`;
    await raw`INSERT INTO ledger_entries (wallet_id, delta, balance_after, reason, idempotency_key, created_at)
      VALUES (${fund}, 1000, 1000, 'fund_share', 'initial-share', now() - INTERVAL '3 seconds'),
        (${fund}, 494, 1494, 'fund_contribution', 'initial-contribution', now() - INTERVAL '2 seconds'),
        (${fund}, 20, 1514, 'adjustment', 'initial-adjustment', now() - INTERVAL '1 second'),
        (${historicalFund}, 1500, 1500, 'fund_contribution', 'historical-contribution', now())`;
    await grantLegacyReward(legacy, walletIds, userId, "legacy-before");

    const [{ pid: migrationPid }] = await migration`SELECT pg_backend_pid() AS pid`;
    const [{ pid: legacyPid }] = await legacy`SELECT pg_backend_pid() AS pid`;
    const [{ pid: blockerPid }] = await blocker`SELECT pg_backend_pid() AS pid`;
    await blocker`BEGIN`;
    blockingMigration = true;
    await blocker`LOCK TABLE ledger_entries IN SHARE MODE`;
    migrationWork = migrate(drizzle({ client: migration }), { migrationsFolder: scratch });
    void migrationWork.catch(() => {});
    await waitForLock(
      () => raw`SELECT ${blockerPid} = ANY(pg_blocking_pids(${migrationPid})) AND EXISTS (
        SELECT 1 FROM pg_locks WHERE pid = ${migrationPid} AND relation = 'wallets'::regclass
          AND mode = 'AccessExclusiveLock' AND granted
      ) AS blocked`,
      "migration 0030 to lock wallets and wait on ledger_entries",
    );
    expect(await hasPhaseBFundSchema(current.db)).toBe(false);
    const startupWaiting = Promise.withResolvers<void>();
    let startupReady = false;
    startupWork = waitForPhaseBFundMigration(
      { db: current.db, logger: { info: () => startupWaiting.resolve(), warn() {}, error() {} } },
      startup.signal,
    ).then(() => {
      startupReady = true;
    });
    await Promise.race([
      startupWaiting.promise,
      startupWork.then(() => {
        throw new Error("Startup completed before migration 0030 committed");
      }),
    ]);

    legacyWork = grantLegacyReward(legacy, walletIds, userId, "legacy-blocked");
    void legacyWork.catch(() => {});
    await waitForLock(
      () => raw`SELECT ${migrationPid} = ANY(pg_blocking_pids(${legacyPid})) AS blocked`,
      "the legacy reward to wait on migration 0030",
    );
    expect(startupReady).toBe(false);
    await blocker`COMMIT`;
    blockingMigration = false;
    await Promise.all([migrationWork, legacyWork, startupWork]);
    expect(await hasPhaseBFundSchema(current.db)).toBe(true);

    expect(await getFund(current, userId, spaceId)).toEqual({
      balance: 1520,
      totalContributed: 1500,
      spaceLevel: 2,
      nextLevelAt: 5000,
    });
    expect(await readSpaceLevel(current, spaceId)).toBe(2);
    expect(await getFund(current, userId, historicalSpaceId)).toEqual({
      balance: 1500,
      totalContributed: 1500,
      spaceLevel: 2,
      nextLevelAt: 5000,
    });
    expect(
      await raw`SELECT id, pending_space_levels FROM wallets WHERE space_id IS NOT NULL ORDER BY id`,
    ).toEqual([fund, historicalFund].sort().map((id) => ({ id, pending_space_levels: null })));
    expect(await raw`SELECT ledger_entry_id FROM wallet_changes`).toEqual([]);

    const reward = {
      userId,
      spaceId,
      reason: "gathering" as const,
      coins: 15,
      xp: 15,
      idempotencyKey: "legacy-blocked",
    };
    expect(await grantReward(current, reward)).toEqual({
      userCoins: 12,
      fundCoins: 3,
      xp: 15,
      replayed: true,
    });
    expect(
      await raw`SELECT currency, balance::int, lifetime_earned::int FROM wallets WHERE user_id = ${userId} ORDER BY currency`,
    ).toEqual([
      { currency: "coin", balance: 24, lifetime_earned: 24 },
      { currency: "xp", balance: 30, lifetime_earned: 30 },
    ]);
    const ledger = await listFundLedger(
      { db: current.db, config: { cursorSecret: "fund-migration-test-cursor-secret" } },
      userId,
      spaceId,
      { limit: 20 },
    );
    expect(ledger.nextCursor).toBeNull();
    expect(
      ledger.items.map(({ reason, delta, balanceAfter, actor }) => [
        reason,
        delta,
        balanceAfter,
        actor?.userId ?? null,
      ]),
    ).toEqual([
      ["fund_share", 3, 1520, userId],
      ["fund_share", 3, 1517, userId],
      ["adjustment", 20, 1514, null],
      ["fund_contribution", 494, 1494, null],
      ["fund_share", 1000, 1000, null],
    ]);

    const nextReward = {
      ...reward,
      coins: 17_500,
      xp: 17_500,
      reason: "quest" as const,
      idempotencyKey: "upgraded-reward",
    };
    expect(await grantReward(current, nextReward)).toEqual({
      userCoins: 14_000,
      fundCoins: 3500,
      xp: 17_500,
      replayed: false,
    });
    expect(await grantReward(current, nextReward)).toEqual({
      userCoins: 14_000,
      fundCoins: 3500,
      xp: 17_500,
      replayed: true,
    });
    const posted = await readReward(current.db, nextReward.idempotencyKey);
    const entry = posted?.entries.find(({ entry }) => entry.reason === "fund_share")?.entry;
    if (!entry) throw new Error("The upgraded reward did not post a fund share");
    expect(
      await raw`SELECT balance::int, lifetime_earned::int, pending_space_levels FROM wallets WHERE id = ${fund}`,
    ).toEqual([
      {
        balance: 5020,
        lifetime_earned: 5000,
        pending_space_levels: [{ ledgerEntryId: entry.id, spaceLevel: 3, t: entry.createdAt.getTime() }],
      },
    ]);
  } finally {
    startup.abort();
    if (blockingMigration) await blocker`ROLLBACK`;
    blocker.release();
    await Promise.allSettled([migrationWork, legacyWork, startupWork]);
    await Promise.all([current.close(), migration.close(), legacy.close()]);
  }
}, 15_000);
