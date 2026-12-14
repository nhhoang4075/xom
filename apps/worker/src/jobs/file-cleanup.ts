import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { HOUR_MS } from "@xom/core/rules";
import type { Deps } from "@xom/services";
import {
  type FileCleanupResult,
  purgeExpiredFiles,
  purgeExpiredRadioTracks,
  purgePrivateChatImages,
} from "@xom/services";

const QUEUE = "file-cleanup";

type CleanupDeps = Pick<Deps, "db" | "clock" | "objectStore">;
type Cleanup = (deps: CleanupDeps) => Promise<FileCleanupResult>;

async function purgeExpiredStorage(deps: CleanupDeps): Promise<FileCleanupResult> {
  const [files] = await Promise.all([
    purgeExpiredFiles(deps),
    purgeExpiredRadioTracks(deps),
    purgePrivateChatImages(deps),
  ]);
  return files;
}

function jobIdFor(runAtMs: number): string {
  return `file-cleanup-${Math.floor(runAtMs / HOUR_MS)}`;
}

export async function startFileCleanup(
  jobQueue: JobQueue,
  deps: CleanupDeps,
  logger: Logger,
  repeat: boolean,
  cleanup: Cleanup = purgeExpiredStorage,
): Promise<JobWorkerHandle> {
  const handle = await jobQueue.process(QUEUE, async () => {
    if (repeat) {
      const nowMs = deps.clock.now().getTime();
      const nextRunAtMs = (Math.floor(nowMs / HOUR_MS) + 1) * HOUR_MS;
      await jobQueue.enqueue(QUEUE, {}, { delayMs: nextRunAtMs - nowMs, jobId: jobIdFor(nextRunAtMs) });
    }
    logger.info("file cleanup completed", await cleanup(deps));
  });
  await jobQueue.enqueue(QUEUE, {}, { jobId: jobIdFor(deps.clock.now().getTime()) });
  return handle;
}
