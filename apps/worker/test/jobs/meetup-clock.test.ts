import { describe, expect, test } from "bun:test";
import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import { MEETUP_CLOCK_QUEUE, scheduleMeetupClock, startMeetupClockJob } from "#src/jobs/meetup-clock.ts";

class RecordingJobQueue implements JobQueue {
  jobs: { queue: string; data: unknown; options: JobOptions }[] = [];
  handler: JobHandler | null = null;

  async enqueue(queue: string, data: unknown, options: JobOptions = {}): Promise<void> {
    this.jobs.push({ queue, data, options });
  }

  async process(_queue: string, handler: JobHandler): Promise<JobWorkerHandle> {
    this.handler = handler;
    return { stop: async () => {} };
  }
}

const MEETUP_ID = "0198b000-0000-7000-8000-000000000001";

describe("meetup clock job", () => {
  test("schedules one job at the start and one at the end, keyed by meetup and time", async () => {
    const queue = new RecordingJobQueue();
    await scheduleMeetupClock(queue, { meetupId: MEETUP_ID, startsAt: 10_000, endsAt: 70_000 }, 4_000);
    expect(queue.jobs).toEqual([
      {
        queue: MEETUP_CLOCK_QUEUE,
        data: { meetupId: MEETUP_ID, kind: "start", at: 10_000 },
        options: { delayMs: 6_000, jobId: `meetup:start:${MEETUP_ID}:10000` },
      },
      {
        queue: MEETUP_CLOCK_QUEUE,
        data: { meetupId: MEETUP_ID, kind: "end", at: 70_000 },
        options: { delayMs: 66_000, jobId: `meetup:end:${MEETUP_ID}:70000` },
      },
    ]);
  });

  test("schedules the reminder ten minutes before the start", async () => {
    const queue = new RecordingJobQueue();
    await scheduleMeetupClock(queue, { meetupId: MEETUP_ID, startsAt: 1_000_000, endsAt: 2_000_000 }, 0);
    expect(queue.jobs[0]).toEqual({
      queue: MEETUP_CLOCK_QUEUE,
      data: { meetupId: MEETUP_ID, kind: "remind", at: 400_000 },
      options: { delayMs: 400_000, jobId: `meetup:remind:${MEETUP_ID}:400000` },
    });
    expect(queue.jobs.map((j) => (j.data as { kind: string }).kind)).toEqual(["remind", "start", "end"]);
  });

  test("a start time already passed schedules only the end", async () => {
    const queue = new RecordingJobQueue();
    await scheduleMeetupClock(queue, { meetupId: MEETUP_ID, startsAt: 10_000, endsAt: 70_000 }, 20_000);
    expect(queue.jobs.map((j) => j.data)).toEqual([{ meetupId: MEETUP_ID, kind: "end", at: 70_000 }]);
  });

  test("a malformed job is refused", async () => {
    const queue = new RecordingJobQueue();
    await startMeetupClockJob(queue, {} as never);
    expect(
      queue.handler?.({ meetupId: MEETUP_ID, kind: "later", at: 1 }, { id: "x", attempt: 1 }),
    ).rejects.toThrow("Invalid meetup clock job");
  });
});
