import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { dueGatheringChecks, type RewardEngineDeps, runGatheringCheck } from "@xom/services";

export const GATHERING_CLOSE_QUEUE = "gathering-close";
const RECOVERY_INTERVAL_MS = 1000;

export async function enqueueGatheringClose(
  jobQueue: JobQueue,
  zoneVisitId: string,
  delayMs: number,
): Promise<void> {
  await jobQueue.enqueue(GATHERING_CLOSE_QUEUE, zoneVisitId, {
    delayMs,
    jobId: `gathering:${zoneVisitId}`,
  });
}

export async function startGatheringCloseJob(
  jobQueue: JobQueue,
  deps: RewardEngineDeps,
  logger: Logger,
): Promise<JobWorkerHandle> {
  const job = await jobQueue.process(GATHERING_CLOSE_QUEUE, async (zoneVisitId) => {
    if (typeof zoneVisitId !== "string") throw new Error("Missing gathering check visit ID");
    await runGatheringCheck(deps, zoneVisitId);
  });

  const recover = async () => {
    for (const zoneVisitId of await dueGatheringChecks(deps)) {
      try {
        await runGatheringCheck(deps, zoneVisitId);
      } catch (error) {
        logger.error("Gathering check failed and will be retried", { zoneVisitId, error });
      }
    }
  };
  let running: Promise<void> | undefined;
  const poll = () => {
    if (running) return;
    running = recover()
      .catch((error) => logger.error("Could not load due gathering checks", { error }))
      .finally(() => {
        running = undefined;
      });
  };
  const timer = setInterval(poll, RECOVERY_INTERVAL_MS);
  poll();
  return {
    async stop() {
      clearInterval(timer);
      await Promise.all([job.stop(), running]);
    },
  };
}
