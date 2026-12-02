import type { DbOrTx } from "@xom/db";
import { sql } from "drizzle-orm";

export async function findUnbalancedWallets(deps: { db: DbOrTx }) {
  return deps.db.execute<{ id: string; balance: number; ledger_sum: number }>(sql`
    SELECT w.id, w.balance, COALESCE(sum(l.delta), 0)::bigint AS ledger_sum
    FROM wallets w LEFT JOIN ledger_entries l ON l.wallet_id = w.id
    GROUP BY w.id HAVING w.balance <> COALESCE(sum(l.delta), 0)`);
}
