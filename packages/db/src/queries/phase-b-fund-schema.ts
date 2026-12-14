import { sql } from "drizzle-orm";
import type { Db } from "#src/client.ts";

export async function hasPhaseBFundSchema(db: Db): Promise<boolean> {
  const [row] = await db.execute<{ ready: boolean }>(sql`
    SELECT
      pg_catalog.to_regclass('wallet_changes') IS NOT NULL AND EXISTS (
        SELECT 1
        FROM pg_catalog.pg_attribute
        WHERE attrelid = pg_catalog.to_regclass('wallets')
          AND attname = 'pending_space_levels'
          AND NOT attisdropped
      ) AS ready
  `);
  return row?.ready === true;
}
