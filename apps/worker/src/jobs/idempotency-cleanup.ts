import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Deps } from "@xom/services";
import { deleteExpiredIdempotencyKeys } from "@xom/services";
import type { Logger } from "#src/logger.ts";

const QUEUE = "maintenance";
const HOUR_MS = 60 * 60 * 1000;

type CleanupDeps = Pick<Deps, "db" | "clock">;
type Cleanup = (deps: CleanupDeps) => Promise<number>;

function jobIdFor(runAtMs: number): string {
  return `idempotency-cleanup-${Math.floor(runAtMs / HOUR_MS)}`;
}

/** Đăng ký lượt dọn khi worker khởi động và lịch quét hằng giờ. */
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
