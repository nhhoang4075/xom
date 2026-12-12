import type { JobQueue } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { HOUR_MS } from "@xom/core/rules";
import { deleteExpiredRewardRecords } from "@xom/services";

const QUEUE = "reward-cleanup";

export async function startRewardCleanup(
  jobQueue: JobQueue,
  deps: Parameters<typeof deleteExpiredRewardRecords>[0],
  logger: Logger,
) {
  const handle = await jobQueue.process(QUEUE, async () => {
    const now = deps.clock.now().getTime();
    const nextHour = Math.floor(now / HOUR_MS) + 1;
    await jobQueue.enqueue(
      QUEUE,
      {},
      {
        delayMs: nextHour * HOUR_MS - now,
        jobId: `reward-cleanup-${nextHour}`,
      },
    );
    logger.info("Reward cleanup completed", await deleteExpiredRewardRecords(deps));
  });
  await jobQueue.enqueue(
    QUEUE,
    {},
    {
      jobId: `reward-cleanup-${Math.floor(deps.clock.now().getTime() / HOUR_MS)}`,
    },
  );
  return handle;
}
