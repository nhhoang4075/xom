import type { JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { listMeetupsEndedSince, notifyRecapReady } from "@xom/services";

const POLL_INTERVAL_MS = 10_000;
const LOOKBACK_MS = 60_000;

type RecapDeps = Parameters<typeof notifyRecapReady>[0];

export async function notifyEndedMeetups(deps: RecapDeps, logger: Logger): Promise<void> {
  const since = new Date(deps.clock.now().getTime() - LOOKBACK_MS);
  for (const source of await listMeetupsEndedSince(deps, since)) {
    try {
      await notifyRecapReady(deps, source);
    } catch (error) {
      logger.error("Meetup recap failed and will be retried", { sourceId: source.id, error });
    }
  }
}

export function startMeetupRecaps(
  deps: RecapDeps,
  logger: Logger,
  intervalMs = POLL_INTERVAL_MS,
): JobWorkerHandle {
  let running: Promise<void> | undefined;
  const poll = () => {
    running ??= notifyEndedMeetups(deps, logger)
      .catch((error) => logger.error("Could not load meetups for recaps", { error }))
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
