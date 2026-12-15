import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { HOUR_MS } from "@xom/core/rules";
import { purgeExpiredRecordings } from "@xom/services";

const QUEUE = "recording-cleanup";

type Cleanup = typeof purgeExpiredRecordings;

function jobIdFor(runAtMs: number): string {
  return `recording-cleanup-${Math.floor(runAtMs / HOUR_MS)}`;
}

export async function startRecordingCleanup(
  jobQueue: JobQueue,
  deps: Parameters<Cleanup>[0],
  logger: Logger,
  repeat: boolean,
  cleanup: Cleanup = purgeExpiredRecordings,
): Promise<JobWorkerHandle> {
  const handle = await jobQueue.process(QUEUE, async () => {
    if (repeat) {
      const nowMs = deps.clock.now().getTime();
      const nextRunAtMs = (Math.floor(nowMs / HOUR_MS) + 1) * HOUR_MS;
      await jobQueue.enqueue(QUEUE, {}, { delayMs: nextRunAtMs - nowMs, jobId: jobIdFor(nextRunAtMs) });
    }
    logger.info("recording cleanup completed", await cleanup(deps));
  });
  await jobQueue.enqueue(QUEUE, {}, { jobId: jobIdFor(deps.clock.now().getTime()) });
  return handle;
}
