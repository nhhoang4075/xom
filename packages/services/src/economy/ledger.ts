/**
 * Nội bộ của `economy`: khoá ví và ghi sổ. Luật mà mọi nơi ghi `wallets`/`ledger_entries` phải theo (spec/03, spec/06):
 *  1. một transaction cho mỗi thao tác;
 *  2. khoá mọi ví chạm tới bằng SELECT … FOR UPDATE, theo thứ tự id tăng dần;
 *  3. kiểm tra idempotency key SAU khi đã có khoá (gọi lặp chờ lần đầu rồi thấy nó);
 *  4. ghi dòng sổ và số dư mới trong cùng transaction.
 * Unique index trên idempotency_key và CHECK (balance >= 0) là chốt chặn cuối.
 */
import { schema, type Tx } from "@xom/db";
import type { LEDGER_REASONS } from "@xom/protocol/enums";
import { and, asc, eq, inArray } from "drizzle-orm";
import { InsufficientFundsError } from "#src/economy/errors.ts";

const { ledgerEntries, wallets } = schema;

/** Tiền tệ của ví: Xu hoặc XP. */
export type Currency = "coin" | "xp";
/** Chủ ví: user hoặc xóm. */
export type WalletOwner = { userId: string } | { spaceId: string };
type LedgerReason = (typeof LEDGER_REASONS)[number];
type Wallet = typeof wallets.$inferSelect;

/** Khoá các ví FOR UPDATE theo thứ tự id cố định để các thao tác song song không bao giờ deadlock. */
export async function lockWallets(tx: Tx, ids: string[]): Promise<Map<string, Wallet>> {
  const rows = await tx
    .select()
    .from(wallets)
    .where(inArray(wallets.id, ids))
    .orderBy(asc(wallets.id))
    .for("update");
  return new Map(rows.map((r) => [r.id, r]));
}

/** Id ví của `owner` và `currency`; chưa có thì ném lỗi (phải gọi `ensureWallet` trước). */
export async function walletIdOf(tx: Tx, owner: WalletOwner, currency: Currency): Promise<string> {
  const cond =
    "userId" in owner
      ? and(eq(wallets.userId, owner.userId), eq(wallets.currency, currency))
      : and(eq(wallets.spaceId, owner.spaceId), eq(wallets.currency, currency));
  const [row] = await tx.select({ id: wallets.id }).from(wallets).where(cond);
  if (!row) throw new Error("wallet missing (call ensureWallet first)");
  return row.id;
}

/** Áp một `delta` lên ví đã khoá và ghi dòng sổ; số dư sau âm thì ném {@link InsufficientFundsError}. */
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
  await tx
    .update(wallets)
    .set({
      balance: balanceAfter,
      lifetimeEarned: e.delta > 0 ? w.lifetimeEarned + e.delta : w.lifetimeEarned,
    })
    .where(eq(wallets.id, w.id));
  w.balance = balanceAfter;
  if (e.delta > 0) w.lifetimeEarned += e.delta;
  if (!entry) throw new Error("ledger insert returned nothing");
  return entry;
}
