import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@xom/core/ports/logger";
import { type Db, hasPhaseBFundSchema } from "@xom/db";

const MIGRATION_POLL_INTERVAL_MS = 1_000;

export async function waitForPhaseBFundMigration(
  { db, logger }: { db: Db; logger: Logger },
  signal?: AbortSignal,
): Promise<void> {
  signal?.throwIfAborted();
  if (!(await hasPhaseBFundSchema(db))) {
    logger.info("Waiting for migration 0030_phase_b_fund to commit");
    do {
      await delay(MIGRATION_POLL_INTERVAL_MS, undefined, { signal });
    } while (!(await hasPhaseBFundSchema(db)));
  }
  signal?.throwIfAborted();
}
