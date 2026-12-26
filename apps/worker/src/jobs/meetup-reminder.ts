import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { reminderAt } from "@xom/core/rules";
import { type MeetupOccurrence, occurrencesToRemind, remindMeetup } from "@xom/services";

export const MEETUP_REMINDER_QUEUE = "meetup-reminder";
const RECOVERY_INTERVAL_MS = 15_000;
const RECOVERY_LOOKAHEAD_MS = 60_000;

const reminderJobId = ({ meetupId, startsAt }: MeetupOccurrence) => `meetup-reminder:${meetupId}:${startsAt}`;

export async function enqueueMeetupReminder(
  jobQueue: JobQueue,
  { meetupId, startsAt }: MeetupOccurrence,
  now: number,
): Promise<void> {
  await jobQueue.enqueue(
    MEETUP_REMINDER_QUEUE,
    { meetupId, startsAt },
    { delayMs: Math.max(0, reminderAt(startsAt) - now), jobId: reminderJobId({ meetupId, startsAt }) },
  );
}

export async function removeMeetupReminder(jobQueue: JobQueue, occurrence: MeetupOccurrence): Promise<void> {
  await jobQueue.remove(MEETUP_REMINDER_QUEUE, reminderJobId(occurrence));
}

function parseOccurrence(data: unknown): MeetupOccurrence {
  const { meetupId, startsAt } = (data ?? {}) as Partial<MeetupOccurrence>;
  if (typeof meetupId !== "string" || typeof startsAt !== "number")
    throw new Error("Invalid meetup reminder job");
  return { meetupId, startsAt };
}

export async function startMeetupReminders(
  jobQueue: JobQueue,
  deps: Parameters<typeof remindMeetup>[0],
  logger: Logger,
): Promise<JobWorkerHandle> {
  const job = await jobQueue.process(MEETUP_REMINDER_QUEUE, (data) =>
    remindMeetup(deps, parseOccurrence(data)),
  );
  const recover = async () => {
    for (const occurrence of await occurrencesToRemind(deps, RECOVERY_LOOKAHEAD_MS))
      await enqueueMeetupReminder(jobQueue, occurrence, deps.clock.now().getTime());
  };
  let running: Promise<void> | undefined;
  const poll = () => {
    running ??= recover()
      .catch((error) => logger.error("Could not schedule due meetup reminders", { error }))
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
