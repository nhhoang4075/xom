import { can, SPACE_LEVELS, spaceLevel } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import type { Fund, LedgerEntry } from "@xom/protocol";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { InsufficientFundsError } from "#src/economy/errors.ts";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden } from "#src/shared/errors.ts";
import { requireMember } from "#src/spaces/spaces.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { ledgerEntries, users, wallets } = schema;

const CONTRIBUTION_REASONS = ["fund_share", "fund_contribution"] as const;
const MAX_CONTRIBUTION = 100_000;

function toFund(balance: number, totalContributed: number): Fund {
  const current = spaceLevel(totalContributed);
  const next = SPACE_LEVELS.find((d) => d.minContributed > totalContributed);
  return {
    balance,
    totalContributed,
    spaceLevel: current.level,
    nextLevelAt: next ? next.minContributed : null,
  };
}

async function readFund(db: DbOrTx, spaceId: string): Promise<Fund> {
  const [wallet] = await db
    .select({ id: wallets.id, balance: wallets.balance })
    .from(wallets)
    .where(and(eq(wallets.spaceId, spaceId), eq(wallets.currency, "coin")))
    .limit(1);
  if (!wallet) return toFund(0, 0);
  const [sum] = await db
    .select({ total: sql<number>`coalesce(sum(${ledgerEntries.delta}), 0)::int` })
    .from(ledgerEntries)
    .where(and(eq(ledgerEntries.walletId, wallet.id), inArray(ledgerEntries.reason, CONTRIBUTION_REASONS)));
  return toFund(wallet.balance, sum?.total ?? 0);
}

export async function getFund(deps: Pick<Deps, "db">, actorId: string, spaceId: string): Promise<Fund> {
  await requireMember(deps, spaceId, actorId);
  return readFund(deps.db, spaceId);
}

export async function listFundLedger(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  opts: { cursor?: string | undefined; limit: number },
): Promise<{ items: LedgerEntry[]; nextCursor: string | null }> {
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "space.view_ledger")) {
    throw forbidden("Khách không thể xem sổ quỹ.");
  }
  let after: { at: string; id: string } | null = null;
  if (opts.cursor) {
    const c = await decodeCursor(deps.config.cursorSecret, "fund_ledger", opts.cursor);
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
        eq(wallets.spaceId, spaceId),
        eq(wallets.currency, "coin"),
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
      ? await encodeCursor(deps.config.cursorSecret, "fund_ledger", {
          sortKey: last.createdAtRaw,
          id: last.entry.id,
        })
      : null;
  return {
    items: pageRows.map(({ entry, currency, actor }) => ({
      ledgerEntryId: entry.id,
      owner: "space",
      ownerId: spaceId,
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

export interface ContributeToFundInput {
  amount: number;
  idempotencyKey: string;
}

export async function contributeToFund(
  deps: Pick<Deps, "db">,
  actorId: string,
  spaceId: string,
  input: ContributeToFundInput,
): Promise<Fund> {
  if (!Number.isInteger(input.amount) || input.amount < 1 || input.amount > MAX_CONTRIBUTION) {
    throw new AppError("validation_failed", "Số Xu góp phải từ 1 đến 100.000.");
  }
  if (!input.idempotencyKey || input.idempotencyKey.length < 8 || input.idempotencyKey.length > 64) {
    throw new AppError("idempotency_key_missing", "Header Idempotency-Key phải từ 8 đến 64 ký tự.");
  }
  const { role } = await requireMember(deps, spaceId, actorId);
  if (!can(role, "fund.contribute")) {
    throw forbidden("Khách không thể góp Xu vào quỹ.");
  }
  const baseKey = `contributeToFund:${actorId}:${input.idempotencyKey}`;
  const userKey = `${baseKey}:user`;
  const fundKey = `${baseKey}:fund`;

  return deps.db.transaction(async (tx) => {
    await ensureWallet({ db: tx }, { userId: actorId }, "coin");
    await ensureWallet({ db: tx }, { spaceId }, "coin");
    const userWalletId = await walletIdOf(tx, { userId: actorId }, "coin");
    const fundWalletId = await walletIdOf(tx, { spaceId }, "coin");
    const locked = await lockWallets(tx, [userWalletId, fundWalletId]);
    const userWallet = locked.get(userWalletId);
    const fundWallet = locked.get(fundWalletId);
    if (!userWallet || !fundWallet) throw new Error("wallet vanished");

    const [prior] = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.idempotencyKey, fundKey))
      .limit(1);
    if (prior) return readFund(tx, spaceId);

    try {
      await post(tx, userWallet, {
        delta: -input.amount,
        reason: "fund_contribution",
        idempotencyKey: userKey,
        refKind: "space",
        refId: spaceId,
        actorId,
      });
    } catch (err) {
      if (err instanceof InsufficientFundsError) {
        throw new AppError("insufficient_funds", "Không đủ Xu trong ví.", {
          balance: err.balance,
          required: err.price,
        });
      }
      throw err;
    }

    await post(tx, fundWallet, {
      delta: input.amount,
      reason: "fund_contribution",
      idempotencyKey: fundKey,
      refKind: "space",
      refId: spaceId,
      actorId,
    });

    return readFund(tx, spaceId);
  });
}
