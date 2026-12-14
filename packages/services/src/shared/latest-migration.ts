import { setTimeout as delay } from "node:timers/promises";
import type { Logger } from "@xom/core/ports/logger";
import { type Db, hasLatestMigration } from "@xom/db";
import { pgErrorCode } from "./errors.ts";

const MIGRATION_POLL_INTERVAL_MS = 1_000;
const RETRYABLE_DATABASE_ERRORS = new Set([
  "08000",
  "08001",
  "08003",
  "08006",
  "53300",
  "57P01",
  "57P02",
  "57P03",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "ENETUNREACH",
  "EPIPE",
  "ETIMEDOUT",
  "ERR_POSTGRES_CONNECTION_CLOSED",
  "ERR_POSTGRES_CONNECTION_FAILED",
  "ERR_POSTGRES_CONNECTION_REFUSED",
  "ERR_POSTGRES_CONNECTION_TIMEOUT",
]);

export async function waitForLatestMigration(
  { db, logger }: { db: Db; logger: Logger },
  signal?: AbortSignal,
): Promise<void> {
  let loggedWaiting = false;
  let loggedDatabaseUnavailable = false;
  while (true) {
    signal?.throwIfAborted();
    let ready = false;
    try {
      ready = await hasLatestMigration(db);
    } catch (err) {
      signal?.throwIfAborted();
      const code = pgErrorCode(err);
      if (code === undefined || !RETRYABLE_DATABASE_ERRORS.has(code)) throw err;
      if (!loggedDatabaseUnavailable) {
        logger.warn(`Database unavailable while checking migrations (${code})`);
        loggedDatabaseUnavailable = true;
      }
    }
    signal?.throwIfAborted();
    if (ready) return;
    if (!loggedWaiting) {
      logger.info("Waiting for the latest database migration to commit");
      loggedWaiting = true;
    }
    await delay(MIGRATION_POLL_INTERVAL_MS, undefined, { signal });
  }
}
