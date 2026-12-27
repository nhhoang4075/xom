import type { JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { closeDueVotes, type VoteDeps } from "@xom/services";

const POLL_INTERVAL_MS = 30_000;

export function startVoteClose(
  deps: VoteDeps,
  logger: Logger,
  intervalMs = POLL_INTERVAL_MS,
): JobWorkerHandle {
  let running: Promise<void> | undefined;
  const poll = () => {
    running ??= closeDueVotes(deps)
      .then((closed) => {
        if (closed > 0) logger.info("Due votes settled", { closed });
      })
      .catch((error) => logger.error("Could not close due votes", { error }))
      .finally(() => {
        running = undefined;
      });
  };
  const timer = setInterval(poll, intervalMs);
  poll();
  return {
    async stop() {
      clearInterval(timer);
      await running;
    },
  };
}
