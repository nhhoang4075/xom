/** Bảng `wallets` và `ledger_entries` (chỉ `economy` ghi, spec/03 §5): tạo ví và sửa tay. */
import { type DbOrTx, schema } from "@xom/db";
import { type Currency, lockWallets, post, type WalletOwner, walletIdOf } from "#src/economy/ledger.ts";
import type { Deps } from "#src/shared/deps.ts";

const { wallets } = schema;

/** Tạo ví Xu/XP của user hoặc xóm nếu chưa có (idempotent, dùng được trong hoặc ngoài transaction). */
export async function ensureWallet(
  deps: { db: DbOrTx },
  owner: WalletOwner,
  currency: Currency,
): Promise<void> {
  const values =
    "userId" in owner
      ? { ownerKind: "user" as const, userId: owner.userId, currency }
      : { ownerKind: "space" as const, spaceId: owner.spaceId, currency };
  await deps.db.insert(wallets).values(values).onConflictDoNothing();
}

/** Đầu vào {@link adjustWallet}: chủ ví, tiền tệ, `delta` (có thể âm), `idempotencyKey` và người thực hiện (tuỳ chọn). */
export type AdjustWalletInput = {
  owner: WalletOwner;
  currency: Currency;
  delta: number;
  idempotencyKey: string;
  actorId?: string | null;
};

/**
 * Sửa tay một ví (công cụ admin, seed, test) bằng một dòng sổ lý do `adjustment`, cùng quy tắc khoá và idempotency. Số dư âm sau khi sửa thì ném `InsufficientFundsError`.
 */
export async function adjustWallet(deps: Pick<Deps, "db">, input: AdjustWalletInput) {
  await ensureWallet(deps, input.owner, input.currency);
  return deps.db.transaction(async (tx) => {
    const walletId = await walletIdOf(tx, input.owner, input.currency);
    const w = (await lockWallets(tx, [walletId])).get(walletId);
    if (!w) throw new Error("wallet vanished");
    const entry = await post(tx, w, {
      delta: input.delta,
      reason: "adjustment",
      idempotencyKey: input.idempotencyKey,
      actorId: input.actorId ?? null,
    });
    return { entryId: entry.id, balance: w.balance };
  });
}
