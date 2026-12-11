import { dayIndex, dayStart, REWARD_RULES, userLevel, xpForLevel } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { LedgerEntry, MyWallets } from "@xom/protocol";
import { and, desc, eq, gt, gte, inArray, lt, sql } from "drizzle-orm";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { toUserSummary } from "#src/users/profile.ts";
import { getUserSettings } from "#src/users/settings.ts";

const { ledgerEntries, users, wallets } = schema;

const CAP_REASONS = Object.entries(REWARD_RULES)
  .filter(([, rule]) => rule.countsTowardDailyCap)
  .map(([reason]) => reason as keyof typeof REWARD_RULES);

export async function getMyWallets(deps: Pick<Deps, "db" | "clock">, userId: string): Promise<MyWallets> {
  const rows = await deps.db
    .select({ id: wallets.id, currency: wallets.currency, balance: wallets.balance })
    .from(wallets)
    .where(eq(wallets.userId, userId));
  const coin = rows.find((r) => r.currency === "coin");
  const xp = rows.find((r) => r.currency === "xp")?.balance ?? 0;
  const level = userLevel(xp);
  const now = deps.clock.now().getTime();
  const { timeZone } = await getUserSettings(deps, userId, now);
  const today = dayIndex(now, timeZone);
  const since = new Date(dayStart(today, timeZone));
  const until = new Date(dayStart(today + 1, timeZone));
  const [earned] = coin
    ? await deps.db
        .select({ total: sql<number>`coalesce(sum(${ledgerEntries.delta}), 0)::int` })
        .from(ledgerEntries)
        .where(
          and(
            eq(ledgerEntries.walletId, coin.id),
            gt(ledgerEntries.delta, 0),
            inArray(ledgerEntries.reason, CAP_REASONS),
            gte(ledgerEntries.createdAt, since),
            lt(ledgerEntries.createdAt, until),
          ),
        )
    : [];
  return {
    coins: coin?.balance ?? 0,
    xp,
    userLevel: level,
    nextLevelXp: xpForLevel(level + 1),
    todayEarnedCoins: earned?.total ?? 0,
  };
}

export async function listMyLedger(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  userId: string,
  opts: { currency?: "coin" | "xp" | undefined; cursor?: string | undefined; limit: number },
): Promise<{ items: LedgerEntry[]; nextCursor: string | null }> {
  let after: { at: string; id: string } | null = null;
  if (opts.cursor) {
    const c = await decodeCursor(deps.config.cursorSecret, "ledger", opts.cursor);
    after = { at: c.sortKey, id: c.id };
  }
  const rows = await deps.db
    .select({
      entry: ledgerEntries,
      currency: wallets.currency,
      actor: users,
      createdAtRaw: sql<string>`${ledgerEntries.createdAt}::text`,
    })
    .from(ledgerEntries)
    .innerJoin(wallets, eq(wallets.id, ledgerEntries.walletId))
    .leftJoin(users, eq(users.id, ledgerEntries.actorId))
    .where(
      and(
        eq(wallets.userId, userId),
        opts.currency ? eq(wallets.currency, opts.currency) : undefined,
        after
          ? sql`(${ledgerEntries.createdAt}, ${ledgerEntries.id}) < (${after.at}::timestamptz, ${after.id}::uuid)`
          : undefined,
      ),
    )
    .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
    .limit(opts.limit + 1);
  const pageRows = rows.slice(0, opts.limit);
  const last = pageRows.at(-1);
  const nextCursor =
    rows.length > opts.limit && last
      ? await encodeCursor(deps.config.cursorSecret, "ledger", {
          sortKey: last.createdAtRaw,
          id: last.entry.id,
        })
      : null;
  return {
    items: pageRows.map(({ entry, currency, actor }) => ({
      ledgerEntryId: entry.id,
      owner: "user",
      ownerId: userId,
      currency,
      delta: entry.delta,
      balanceAfter: entry.balanceAfter,
      reason: entry.reason,
      actor: actor ? toUserSummary(actor) : null,
      ref: entry.refKind && entry.refId ? { kind: entry.refKind, id: entry.refId } : null,
      createdAt: entry.createdAt.toISOString(),
    })),
    nextCursor,
  };
}
