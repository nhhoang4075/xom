import { can, SPACE_LEVELS, spaceLevel } from "@xom/core/rules";
import { type DbOrTx, schema } from "@xom/db";
import { type Fund, FundContributionRequest, type LedgerEntry } from "@xom/protocol";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { InsufficientFundsError } from "#src/economy/errors.ts";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import { decodeCursor, encodeCursor } from "#src/shared/cursor.ts";
import type { Deps } from "#src/shared/deps.ts";
import { AppError, forbidden, notFound } from "#src/shared/errors.ts";
import { toUserSummary } from "#src/users/profile.ts";

const { ledgerEntries, spaceMembers, spaces, users, wallets } = schema;

async function requireFundMember(db: DbOrTx, actorId: string, spaceId: string, lock = false) {
  const query = db
    .select({ spaceId: spaces.id, role: spaceMembers.role })
    .from(spaces)
    .innerJoin(spaceMembers, eq(spaceMembers.spaceId, spaces.id))
    .where(and(eq(spaces.id, spaceId), eq(spaceMembers.userId, actorId), isNull(spaces.deletedAt)));
  const [member] = await (lock ? query.for("share", { of: [spaces, spaceMembers] }) : query);
  if (!member) throw notFound("Không tìm thấy xóm.");
  return member;
}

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
    .select({ balance: wallets.balance, totalContributed: wallets.lifetimeEarned })
    .from(wallets)
    .where(and(eq(wallets.spaceId, spaceId), eq(wallets.currency, "coin")))
    .limit(1);
  return toFund(wallet?.balance ?? 0, wallet?.totalContributed ?? 0);
}

export async function getFund(deps: Pick<Deps, "db">, actorId: string, spaceId: string): Promise<Fund> {
  const [fund] = await deps.db
    .select({ balance: wallets.balance, totalContributed: wallets.lifetimeEarned })
    .from(spaces)
    .innerJoin(spaceMembers, eq(spaceMembers.spaceId, spaces.id))
    .leftJoin(wallets, and(eq(wallets.spaceId, spaces.id), eq(wallets.currency, "coin")))
    .where(and(eq(spaces.id, spaceId), eq(spaceMembers.userId, actorId), isNull(spaces.deletedAt)));
  if (!fund) throw notFound("Không tìm thấy xóm.");
  return toFund(fund.balance ?? 0, fund.totalContributed ?? 0);
}

export async function listFundLedger(
  deps: { db: Deps["db"]; config: Pick<Deps["config"], "cursorSecret"> },
  actorId: string,
  spaceId: string,
  opts: { cursor?: string | undefined; limit: number },
): Promise<{ items: LedgerEntry[]; nextCursor: string | null }> {
  const rows = await deps.db.transaction(
    async (tx) => {
      const { role } = await requireFundMember(tx, actorId, spaceId);
      if (!can(role, "space.view_ledger")) throw forbidden("Khách không thể xem sổ quỹ.");
      const after = opts.cursor
        ? await decodeCursor(deps.config.cursorSecret, "fund_ledger", opts.cursor)
        : null;
      return tx
        .select({
          entry: ledgerEntries,
          currency: wallets.currency,
          actor: {
            id: users.id,
            handle: users.handle,
            displayName: users.displayName,
            photoKey: users.photoKey,
          },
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
              ? sql`(${ledgerEntries.createdAt}, ${ledgerEntries.id}) < (${after.sortKey}::timestamptz, ${after.id}::uuid)`
              : undefined,
          ),
        )
        .orderBy(desc(ledgerEntries.createdAt), desc(ledgerEntries.id))
        .limit(opts.limit + 1);
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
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
  deps: { db: DbOrTx },
  actorId: string,
  requestedSpaceId: string,
  input: ContributeToFundInput,
): Promise<Fund> {
  if (!FundContributionRequest.safeParse(input).success) {
    throw new AppError("validation_failed", "Số Xu góp phải là số nguyên dương hợp lệ.");
  }
  if (!input.idempotencyKey || input.idempotencyKey.length < 8 || input.idempotencyKey.length > 64) {
    throw new AppError("idempotency_key_missing", "Header Idempotency-Key phải từ 8 đến 64 ký tự.");
  }
  const userKey = `contributeToFund:${actorId}:${input.idempotencyKey}`;
  const fundKey = `contributeToFund:fund:${actorId}:${input.idempotencyKey}`;

  return deps.db.transaction(async (tx) => {
    const { spaceId, role } = await requireFundMember(tx, actorId, requestedSpaceId, true);
    if (!can(role, "fund.contribute")) throw forbidden("Khách không thể góp Xu vào quỹ.");

    await ensureWallet({ db: tx }, { userId: actorId }, "coin");
    await ensureWallet({ db: tx }, { spaceId }, "coin");
    const userWalletId = await walletIdOf(tx, { userId: actorId }, "coin");
    const fundWalletId = await walletIdOf(tx, { spaceId }, "coin");
    const locked = await lockWallets(tx, [userWalletId, fundWalletId]);
    const userWallet = locked.get(userWalletId);
    const fundWallet = locked.get(fundWalletId);
    if (!userWallet || !fundWallet) throw new Error("wallet vanished");

    const [prior] = await tx
      .select({
        walletId: ledgerEntries.walletId,
        reason: ledgerEntries.reason,
        refKind: ledgerEntries.refKind,
        refId: ledgerEntries.refId,
        delta: ledgerEntries.delta,
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.idempotencyKey, userKey));
    if (prior) {
      if (
        prior.reason !== "fund_contribution" ||
        prior.walletId !== userWalletId ||
        prior.refKind !== "space" ||
        prior.refId !== spaceId ||
        prior.delta !== -input.amount
      ) {
        throw new AppError("idempotency_conflict", "Khoá Idempotency-Key đã được dùng cho giao dịch khác.");
      }
      return readFund(tx, spaceId);
    }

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
