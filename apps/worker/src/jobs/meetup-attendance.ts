import type { JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { listUncountedOccurrences, recordAttendance } from "@xom/services";

const POLL_INTERVAL_MS = 30_000;

type AttendanceDeps = Parameters<typeof recordAttendance>[0];

export async function countEndedMeetups(deps: AttendanceDeps, logger: Logger): Promise<void> {
  for (const occurrence of await listUncountedOccurrences(deps)) {
    const { meetupId } = occurrence;
    try {
      const attendees = await recordAttendance(deps, occurrence);
      if (attendees > 0) logger.info("Meetup attendance recorded", { meetupId, attendees });
    } catch (error) {
      logger.error("Meetup attendance failed and will be retried", { meetupId, error });
    }
  }
}

export function startMeetupAttendance(
  deps: AttendanceDeps,
  logger: Logger,
  intervalMs = POLL_INTERVAL_MS,
): JobWorkerHandle {
  let running: Promise<void> | undefined;
  const poll = () => {
    running ??= countEndedMeetups(deps, logger)
      .catch((error) => logger.error("Could not load ended meetups", { error }))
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
