/**
 * Sample money paths. The real use cases live in packages/services/economy and call these
 * (or copy their shape). Rules that every writer of wallets/ledger_entries must follow:
 *  1. one transaction per operation;
 *  2. lock every wallet touched with SELECT … FOR UPDATE, in ascending wallet id order;
 *  3. check the idempotency key AFTER taking the lock (a replay waits for the first call, then sees it);
 *  4. write the ledger entry and the new balance in the same transaction.
 * The unique index on idempotency_key and CHECK (balance >= 0) are the last line of defence.
 */
import type { DIRS, LEDGER_REASONS, REWARD_REASONS } from "@xom/protocol/enums";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db, DbOrTx, Tx } from "#src/client.ts";
import { items, ledgerEntries, spaceItems, wallets } from "#src/schema/index.ts";

type Currency = "xu" | "xp";
type Dir = (typeof DIRS)[number];
type LedgerReason = (typeof LEDGER_REASONS)[number];
type RewardReason = (typeof REWARD_REASONS)[number];
type Wallet = typeof wallets.$inferSelect;

/** Lỗi: số dư ví không đủ để trừ (mã `INSUFFICIENT_FUNDS`); mang `balance` và `price`. */
export class InsufficientFundsError extends Error {
  readonly code = "INSUFFICIENT_FUNDS";
  constructor(
    readonly balance: number,
    readonly price: number,
  ) {
    super(`balance ${balance} < price ${price}`);
  }
}
/**
 * Lỗi: món không bán được (không có, không phải `furniture`, không có giá hoặc đã ngừng bán); mã `NOT_FOR_SALE`.
 */
export class NotForSaleError extends Error {
  readonly code = "NOT_FOR_SALE";
}

/** Tạo ví Xu/XP của user hoặc xóm nếu chưa có (idempotent, dùng được trong hoặc ngoài transaction). */
export async function ensureWallet(
  db: DbOrTx,
  owner: { userId: string } | { spaceId: string },
  currency: Currency,
): Promise<void> {
  const values =
    "userId" in owner
      ? { ownerKind: "user" as const, userId: owner.userId, currency }
      : { ownerKind: "space" as const, spaceId: owner.spaceId, currency };
  await db.insert(wallets).values(values).onConflictDoNothing();
}

/** Lock wallets FOR UPDATE in a stable order (by id) so concurrent operations never deadlock. */
async function lockWallets(tx: Tx, ids: string[]): Promise<Map<string, Wallet>> {
  const rows = await tx
    .select()
    .from(wallets)
    .where(inArray(wallets.id, ids))
    .orderBy(asc(wallets.id))
    .for("update");
  return new Map(rows.map((r) => [r.id, r]));
}

async function walletIdOf(tx: Tx, owner: { userId: string } | { spaceId: string }, currency: Currency) {
  const cond =
    "userId" in owner
      ? and(eq(wallets.userId, owner.userId), eq(wallets.currency, currency))
      : and(eq(wallets.spaceId, owner.spaceId), eq(wallets.currency, currency));
  const [row] = await tx.select({ id: wallets.id }).from(wallets).where(cond);
  if (!row) throw new Error("wallet missing (call ensureWallet first)");
  return row.id;
}

/** Apply one delta to a locked wallet and append the ledger entry. */
async function post(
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

/**
 * Đầu vào {@link purchaseSpaceItem}: xóm, món, người mua, `idempotencyKey` (client sinh mỗi lần bấm, header Idempotency-Key), vị trí đặt tuỳ chọn (không có thì cất thẳng vào kho xóm) và `voteId` nếu đã qua bình chọn.
 */
export type PurchaseInput = {
  spaceId: string;
  itemKey: string;
  buyerId: string;
  /** client-generated per click (Idempotency-Key header) */
  idempotencyKey: string;
  /** No placement = the item goes straight into the space storage. */
  placement?: { tx: number; ty: number; dir?: Dir; zoneId?: string | null } | null;
  voteId?: string | null;
};
/**
 * Kết quả mua: id SpaceItem và dòng sổ vừa tạo, số dư quỹ sau đó, và `replayed` (true = khoá này đã xử lý trước đó, không trừ tiền lần nữa).
 */
export type PurchaseResult = {
  spaceItemId: string;
  ledgerEntryId: string;
  balance: number;
  /** true = this key was already processed; nothing was charged again */
  replayed: boolean;
};

/**
 * Mua một món `furniture` bằng quỹ xóm rồi đặt (hoặc cất kho), trong một transaction.
 * Khoá ví quỹ, kiểm `idempotencyKey` sau khi có khoá (gọi lặp thì trả kết quả cũ), ném {@link NotForSaleError} nếu món không bán được và {@link InsufficientFundsError} nếu quỹ không đủ.
 */
export async function purchaseSpaceItem(db: Db, input: PurchaseInput): Promise<PurchaseResult> {
  await ensureWallet(db, { spaceId: input.spaceId }, "xu");
  return db.transaction(async (tx) => {
    const walletId = await walletIdOf(tx, { spaceId: input.spaceId }, "xu");
    const locked = await lockWallets(tx, [walletId]);
    const wallet = locked.get(walletId);
    if (!wallet) throw new Error("wallet vanished");

    // replay? (checked after the lock, so a concurrent duplicate waits here and then sees the first)
    const [prior] = await tx
      .select({ entryId: ledgerEntries.id, spaceItemId: spaceItems.id })
      .from(ledgerEntries)
      .leftJoin(spaceItems, eq(spaceItems.ledgerEntryId, ledgerEntries.id))
      .where(eq(ledgerEntries.idempotencyKey, input.idempotencyKey));
    if (prior) {
      if (!prior.spaceItemId) throw new Error("idempotency key reused for a different operation");
      return {
        spaceItemId: prior.spaceItemId,
        ledgerEntryId: prior.entryId,
        balance: wallet.balance,
        replayed: true,
      };
    }

    const [item] = await tx.select().from(items).where(eq(items.itemKey, input.itemKey));
    if (!item || item.kind !== "furniture" || item.price == null || item.retiredAt)
      throw new NotForSaleError(input.itemKey);

    const spaceItemId = Bun.randomUUIDv7();
    const entry = await post(tx, wallet, {
      delta: -item.price,
      reason: "purchase",
      idempotencyKey: input.idempotencyKey,
      refKind: "space_item",
      refId: spaceItemId,
      actorId: input.buyerId,
    });
    await tx.insert(spaceItems).values({
      id: spaceItemId,
      spaceId: input.spaceId,
      itemKey: item.itemKey,
      ...(input.placement
        ? {
            zoneId: input.placement.zoneId ?? null,
            tx: input.placement.tx,
            ty: input.placement.ty,
            dir: input.placement.dir ?? "down",
          }
        : { storedAt: new Date() }),
      placedBy: input.buyerId,
      ledgerEntryId: entry.id,
      voteId: input.voteId ?? null,
    });
    return { spaceItemId, ledgerEntryId: entry.id, balance: wallet.balance, replayed: false };
  });
}

/**
 * Đầu vào {@link grantReward}: người nhận, xóm nơi kiếm được (null = không chia quỹ), lý do thưởng, tổng Xu trước khi chia quỹ (đã bị trần bởi `packages/core/rules`), XP, `idempotencyKey` (suy từ BusEvent, ví dụ `focus:{focusSessionId}`) và `fundShareRate` (mặc định 0,2: 20% mọi khoản thưởng vào quỹ xóm, spec/02).
 */
export type RewardInput = {
  userId: string;
  /** space where it was earned; null = no fund share (e.g. earned outside any space) */
  spaceId: string | null;
  reason: RewardReason;
  /** total Xu earned before the fund split, already capped by packages/core/rules */
  xu: number;
  xp: number;
  /** derived from the BusEvent, e.g. `focus:{focusSessionId}` */
  idempotencyKey: string;
  refKind?: string;
  refId?: string;
  /** default 0.2 (spec 02: 20% of every reward goes to the space fund) */
  fundShareRate?: number;
};
/**
 * Kết quả thưởng: Xu cho user, Xu vào quỹ, XP, và `replayed` (true = đã xử lý trước đó, không cộng lại).
 */
export type RewardResult = { userXu: number; fundXu: number; xp: number; replayed: boolean };

/**
 * Chia Xu thưởng: quỹ xóm nhận `floor(xu * rate)` (mặc định 20%, làm tròn xuống), user giữ phần còn lại. Quy tắc làm tròn là đề xuất, thuộc `core/economy`.
 */
export function splitReward(xu: number, rate = 0.2) {
  const fundXu = Math.floor(xu * rate);
  return { userXu: xu - fundXu, fundXu };
}

/**
 * Cộng thưởng nguyên tử: Xu cho user (80%) + Xu vào quỹ xóm (20%, lý do `fund_share`) + XP cho user, trong một transaction.
 * Khoá các ví theo thứ tự id tăng dần; khoá idempotency của dòng sổ là `${key}:user`, `${key}:fund`, `${key}:xp`, nếu đã có thì trả `replayed: true` mà không cộng lại.
 */
export async function grantReward(db: Db, r: RewardInput): Promise<RewardResult> {
  const { userXu, fundXu } = r.spaceId ? splitReward(r.xu, r.fundShareRate) : { userXu: r.xu, fundXu: 0 };
  await ensureWallet(db, { userId: r.userId }, "xu");
  await ensureWallet(db, { userId: r.userId }, "xp");
  if (r.spaceId && fundXu > 0) await ensureWallet(db, { spaceId: r.spaceId }, "xu");

  return db.transaction(async (tx) => {
    const userXuId = await walletIdOf(tx, { userId: r.userId }, "xu");
    const userXpId = await walletIdOf(tx, { userId: r.userId }, "xp");
    const fundId = r.spaceId && fundXu > 0 ? await walletIdOf(tx, { spaceId: r.spaceId }, "xu") : null;
    const locked = await lockWallets(tx, [userXuId, userXpId, ...(fundId ? [fundId] : [])]);

    const [prior] = await tx
      .select({ id: ledgerEntries.id })
      .from(ledgerEntries)
      .where(
        inArray(ledgerEntries.idempotencyKey, [
          `${r.idempotencyKey}:user`,
          `${r.idempotencyKey}:fund`,
          `${r.idempotencyKey}:xp`,
        ]),
      )
      .limit(1);
    if (prior) return { userXu, fundXu, xp: r.xp, replayed: true };

    const base = { refKind: r.refKind, refId: r.refId };
    const get = (id: string) => {
      const w = locked.get(id);
      if (!w) throw new Error("wallet vanished");
      return w;
    };
    if (userXu > 0)
      await post(tx, get(userXuId), {
        ...base,
        delta: userXu,
        reason: r.reason,
        idempotencyKey: `${r.idempotencyKey}:user`,
      });
    if (fundId)
      await post(tx, get(fundId), {
        ...base,
        delta: fundXu,
        reason: "fund_share",
        idempotencyKey: `${r.idempotencyKey}:fund`,
        actorId: r.userId,
      });
    if (r.xp > 0)
      await post(tx, get(userXpId), {
        ...base,
        delta: r.xp,
        reason: r.reason,
        idempotencyKey: `${r.idempotencyKey}:xp`,
      });
    return { userXu, fundXu, xp: r.xp, replayed: false };
  });
}

/** Kiểm tra dựng lại: số dư ví phải bằng tổng `delta` trong sổ. Trả các ví lệch. */
export async function findUnbalancedWallets(db: DbOrTx) {
  return db.execute<{ id: string; balance: number; ledger_sum: number }>(sql`
    SELECT w.id, w.balance, COALESCE(sum(l.delta), 0)::bigint AS ledger_sum
    FROM wallets w LEFT JOIN ledger_entries l ON l.wallet_id = w.id
    GROUP BY w.id HAVING w.balance <> COALESCE(sum(l.delta), 0)`);
}

/**
 * Sửa tay một ví (công cụ admin, seed, test) bằng một dòng sổ lý do `adjustment`, cùng quy tắc khoá và idempotency. Số dư âm sau khi sửa thì ném {@link InsufficientFundsError}.
 */
export async function adjustWallet(
  db: Db,
  owner: { userId: string } | { spaceId: string },
  currency: Currency,
  delta: number,
  idempotencyKey: string,
  actorId: string | null = null,
) {
  await ensureWallet(db, owner, currency);
  return db.transaction(async (tx) => {
    const walletId = await walletIdOf(tx, owner, currency);
    const w = (await lockWallets(tx, [walletId])).get(walletId);
    if (!w) throw new Error("wallet vanished");
    const entry = await post(tx, w, { delta, reason: "adjustment", idempotencyKey, actorId });
    return { entryId: entry.id, balance: w.balance };
  });
}
