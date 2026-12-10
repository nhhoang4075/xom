import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { GATHERING_DEFAULTS } from "@xom/core/rules";
import { closeEndedGatherings, type RewardEngineDeps } from "@xom/services";

export const GATHERING_CLOSE_QUEUE = "gathering-close";

export interface GatheringCloseJobData {
  spaceId: string;
  zoneId: string;
  sourceBusEventId: string;
}

export async function enqueueGatheringClose(
  jobQueue: JobQueue,
  data: GatheringCloseJobData,
  delayMs = GATHERING_DEFAULTS.dipToleranceMs + 1000,
): Promise<void> {
  await jobQueue.enqueue(GATHERING_CLOSE_QUEUE, data, {
    delayMs,
    jobId: `gathering:${data.zoneId}`,
  });
}

export async function startGatheringCloseJob(
  jobQueue: JobQueue,
  deps: RewardEngineDeps,
  logger: Logger,
): Promise<JobWorkerHandle> {
  return jobQueue.process(GATHERING_CLOSE_QUEUE, async (raw) => {
    const data = raw as GatheringCloseJobData;
    const { closed } = await closeEndedGatherings(deps, {
      spaceId: data.spaceId,
      zoneId: data.zoneId,
      sourceBusEventId: data.sourceBusEventId,
    });
    if (closed.length > 0) {
      logger.info("closed ended gatherings", { zoneId: data.zoneId, count: closed.length });
    }
  });
}
