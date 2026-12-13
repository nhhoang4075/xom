import type { JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import { type MeetupClockJob, meetupClockJobs, runMeetupClock } from "@xom/services";
import type { WorkerDeps } from "#src/consumer.ts";

export const MEETUP_CLOCK_QUEUE = "meetup-clock";

export async function scheduleMeetupClock(
  jobQueue: JobQueue,
  meetup: { meetupId: string; startsAt: number; endsAt: number },
  now: number,
): Promise<void> {
  for (const job of meetupClockJobs(meetup)) {
    if (job.kind !== "end" && job.at < now) continue;
    await jobQueue.enqueue(MEETUP_CLOCK_QUEUE, job, {
      delayMs: Math.max(0, job.at - now),
      jobId: `meetup:${job.kind}:${job.meetupId}:${job.at}`,
    });
  }
}

export async function startMeetupClockJob(
  jobQueue: JobQueue,
  deps: Pick<WorkerDeps, "db" | "clock" | "ids" | "eventBus">,
): Promise<JobWorkerHandle> {
  return jobQueue.process(MEETUP_CLOCK_QUEUE, async (data) => {
    await runMeetupClock(deps, parseJob(data));
  });
}

function parseJob(data: unknown): MeetupClockJob {
  const job = data as Partial<MeetupClockJob> | null;
  if (
    !job ||
    typeof job.meetupId !== "string" ||
    (job.kind !== "remind" && job.kind !== "start" && job.kind !== "end") ||
    typeof job.at !== "number"
  )
    throw new Error("Invalid meetup clock job");
  return { meetupId: job.meetupId, kind: job.kind, at: job.at };
}
