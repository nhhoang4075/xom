import { spaceLevel } from "@xom/core/rules";
import { schema, type Tx } from "@xom/db";
import type { LEDGER_REASONS } from "@xom/protocol/enums";
import { and, asc, eq, inArray } from "drizzle-orm";
import { InsufficientFundsError } from "#src/economy/errors.ts";
import { AppError } from "#src/shared/errors.ts";

const { ledgerEntries, walletChanges, wallets } = schema;

export type Currency = "coin" | "xp";
export type WalletOwner = { userId: string } | { spaceId: string };
type LedgerReason = (typeof LEDGER_REASONS)[number];
type Wallet = typeof wallets.$inferSelect;

export async function lockWallets(tx: Tx, ids: string[]): Promise<Map<string, Wallet>> {
  const rows = await tx
    .select()
    .from(wallets)
    .where(inArray(wallets.id, ids))
    .orderBy(asc(wallets.id))
    .for("update");
  return new Map(rows.map((r) => [r.id, r]));
}

export async function walletIdOf(tx: Tx, owner: WalletOwner, currency: Currency): Promise<string> {
  const cond =
    "userId" in owner
      ? and(eq(wallets.userId, owner.userId), eq(wallets.currency, currency))
      : and(eq(wallets.spaceId, owner.spaceId), eq(wallets.currency, currency));
  const [row] = await tx.select({ id: wallets.id }).from(wallets).where(cond);
  if (!row) throw new Error("wallet missing (call ensureWallet first)");
  return row.id;
}

export async function post(
  tx: Tx,
  w: Wallet,
  e: {
    delta: number;
    reason: LedgerReason;
    idempotencyKey: string;
    refKind?: string;
    refId?: string;
    actorId?: string | null;
  },
) {
  const balanceAfter = w.balance + e.delta;
  const fund = w.ownerKind === "space" && w.currency === "coin";
  const contributesToFund =
    fund && e.delta > 0 && (e.reason === "fund_share" || e.reason === "fund_contribution");
  const earned = contributesToFund || (!fund && e.delta > 0) ? e.delta : 0;
  const lifetimeEarned = w.lifetimeEarned + earned;
  if (![w.balance, w.lifetimeEarned, e.delta, balanceAfter, lifetimeEarned].every(Number.isSafeInteger)) {
    throw new AppError("validation_failed", "Giá trị vượt phạm vi số nguyên hệ thống hỗ trợ.");
  }
  if (balanceAfter < 0) throw new InsufficientFundsError(w.balance, -e.delta);

  const [entry] = await tx
    .insert(ledgerEntries)
    .values({
      walletId: w.id,
      delta: e.delta,
      balanceAfter,
      reason: e.reason,
      idempotencyKey: e.idempotencyKey,
      refKind: e.refKind ?? null,
      refId: e.refId ?? null,
      actorId: e.actorId ?? null,
    })
    .returning();
  if (!entry) throw new Error("ledger insert returned nothing");

  const previousLevel = spaceLevel(w.lifetimeEarned).level;
  const nextLevel = spaceLevel(lifetimeEarned).level;
  if (contributesToFund && nextLevel > previousLevel) {
    w.pendingSpaceLevels = [
      ...(w.pendingSpaceLevels ?? []),
      { ledgerEntryId: entry.id, spaceLevel: nextLevel, t: entry.createdAt.getTime() },
    ];
  }

  await tx
    .update(wallets)
    .set({ balance: balanceAfter, lifetimeEarned, pendingSpaceLevels: w.pendingSpaceLevels })
    .where(eq(wallets.id, w.id));
  if (e.reason === "fund_contribution") {
    await tx.insert(walletChanges).values({ ledgerEntryId: entry.id });
  }
  w.balance = balanceAfter;
  w.lifetimeEarned = lifetimeEarned;
  return entry;
}
