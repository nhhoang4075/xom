import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { isReminderDue, reminderAt } from "@xom/core/rules";
import { type MeetupReminder, occurrencesToRemind, remindMeetup } from "@xom/services";

export const MEETUP_REMINDER_QUEUE = "meetup-reminder";
const RECOVERY_INTERVAL_MS = 15_000;
const RECOVERY_LOOKAHEAD_MS = 60_000;

const reminderJobId = ({ meetupId, startsAt }: MeetupReminder) => `meetup-reminder:${meetupId}:${startsAt}`;

export async function enqueueMeetupReminder(
  jobQueue: JobQueue,
  { meetupId, startsAt }: MeetupReminder,
  now: number,
): Promise<void> {
  await jobQueue.enqueue(
    MEETUP_REMINDER_QUEUE,
    { meetupId, startsAt },
    { delayMs: Math.max(0, reminderAt(startsAt) - now), jobId: reminderJobId({ meetupId, startsAt }) },
  );
}

export async function removeMeetupReminder(jobQueue: JobQueue, reminder: MeetupReminder): Promise<void> {
  await jobQueue.remove(MEETUP_REMINDER_QUEUE, reminderJobId(reminder));
}

function parseReminder(data: unknown): MeetupReminder {
  const { meetupId, startsAt } = (data ?? {}) as Partial<MeetupReminder>;
  if (typeof meetupId !== "string" || typeof startsAt !== "number")
    throw new Error("Invalid meetup reminder job");
  return { meetupId, startsAt };
}

export async function startMeetupReminders(
  jobQueue: JobQueue,
  deps: Parameters<typeof remindMeetup>[0],
  logger: Logger,
  recoveryIntervalMs = RECOVERY_INTERVAL_MS,
): Promise<JobWorkerHandle> {
  const handled = new Map<string, number>();
  const job = await jobQueue.process(MEETUP_REMINDER_QUEUE, async (data) => {
    const reminder = parseReminder(data);
    const due = isReminderDue(reminder.startsAt, deps.clock.now().getTime());
    await remindMeetup(deps, reminder);
    if (due) handled.set(reminderJobId(reminder), reminder.startsAt);
  });
  const recover = async () => {
    const now = deps.clock.now().getTime();
    for (const [jobId, startsAt] of handled) if (startsAt <= now) handled.delete(jobId);
    for (const reminder of await occurrencesToRemind(deps, RECOVERY_LOOKAHEAD_MS))
      if (!handled.has(reminderJobId(reminder)))
        await enqueueMeetupReminder(jobQueue, reminder, deps.clock.now().getTime());
  };
  let running: Promise<void> | undefined;
  const poll = () => {
    running ??= recover()
      .catch((error) => logger.error("Could not schedule due meetup reminders", { error }))
      .finally(() => {
        running = undefined;
      });
  };
  const timer = setInterval(poll, recoveryIntervalMs);
  poll();
  return {
    async stop() {
      clearInterval(timer);
      await Promise.all([job.stop(), running]);
    },
  };
}
