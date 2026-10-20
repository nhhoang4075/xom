/** Thưởng Xu/XP: chia theo `core` (spec/02 §3.4) rồi ghi sổ nguyên tử (spec/06 §4). */
import { splitReward } from "@xom/core/rules";
import { schema } from "@xom/db";
import type { REWARD_REASONS } from "@xom/protocol/enums";
import { inArray } from "drizzle-orm";
import { lockWallets, post, walletIdOf } from "#src/economy/ledger.ts";
import { ensureWallet } from "#src/economy/wallets.ts";
import type { Deps } from "#src/shared/deps.ts";

const { ledgerEntries } = schema;

type RewardReason = (typeof REWARD_REASONS)[number];

/**
 * Đầu vào {@link grantReward}: người nhận, xóm nơi kiếm được (null = không chia quỹ), lý do thưởng, tổng Xu trước khi chia quỹ (đã bị trần bởi `packages/core/rules`), XP và `idempotencyKey` (suy từ BusEvent, ví dụ `focus:{focusSessionId}`).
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
};
/**
 * Kết quả thưởng: Xu cho user, Xu vào quỹ, XP, và `replayed` (true = đã xử lý trước đó, không cộng lại).
 */
export type RewardResult = { userXu: number; fundXu: number; xp: number; replayed: boolean };

/**
 * Cộng thưởng nguyên tử: Xu cho user + Xu vào quỹ xóm (lý do `fund_share`, phần chia do `splitReward` của core: 20% làm tròn nửa lên) + XP cho user, trong một transaction.
 * Khoá các ví theo thứ tự id tăng dần; khoá idempotency của dòng sổ là `${key}:user`, `${key}:fund`, `${key}:xp`, nếu đã có thì trả `replayed: true` mà không cộng lại.
 */
export async function grantReward(deps: Pick<Deps, "db">, r: RewardInput): Promise<RewardResult> {
  const { userXu, fundXu } = splitReward(r.xu, r.spaceId !== null);
  const { db } = deps;
  await ensureWallet(deps, { userId: r.userId }, "xu");
  await ensureWallet(deps, { userId: r.userId }, "xp");
  if (r.spaceId && fundXu > 0) await ensureWallet(deps, { spaceId: r.spaceId }, "xu");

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
