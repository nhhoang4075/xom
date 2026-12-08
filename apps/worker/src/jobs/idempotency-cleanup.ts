import type { AppEnv } from "@xom/adapters";
import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import type { Deps } from "@xom/services";
import { deleteExpiredIdempotencyKeys } from "@xom/services";

const QUEUE = "idempotency-cleanup";
const HOUR_MS = 60 * 60 * 1000;

type CleanupDeps = Pick<Deps, "db" | "clock">;
type Cleanup = (deps: CleanupDeps) => Promise<number>;

function jobIdFor(runAtMs: number): string {
  return `idempotency-cleanup-${Math.floor(runAtMs / HOUR_MS)}`;
}

export function repeatsCleanup(appEnv: AppEnv): boolean {
  return appEnv === "production";
}

export async function startIdempotencyCleanup(
  jobQueue: JobQueue,
  deps: CleanupDeps,
  logger: Logger,
  repeat: boolean,
  cleanup: Cleanup = deleteExpiredIdempotencyKeys,
): Promise<JobWorkerHandle> {
  const handle = await jobQueue.process(QUEUE, async () => {
    if (repeat) {
      const nowMs = deps.clock.now().getTime();
      const nextRunAtMs = (Math.floor(nowMs / HOUR_MS) + 1) * HOUR_MS;
      await jobQueue.enqueue(QUEUE, {}, { delayMs: nextRunAtMs - nowMs, jobId: jobIdFor(nextRunAtMs) });
    }

    const deleted = await cleanup(deps);
    logger.info("idempotency cleanup completed", { deleted });
  });

  const nowMs = deps.clock.now().getTime();
  await jobQueue.enqueue(QUEUE, {}, { jobId: jobIdFor(nowMs) });
  return handle;
}
