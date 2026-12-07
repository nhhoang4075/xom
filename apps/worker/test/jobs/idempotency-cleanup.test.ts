import { describe, expect, test } from "bun:test";
import { FakeClock } from "@xom/adapters";
import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import { startIdempotencyCleanup } from "#src/jobs/idempotency-cleanup.ts";
import type { Logger } from "#src/logger.ts";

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

describe("idempotency cleanup job", () => {
  test("runs on startup and schedules the next hourly sweep", async () => {
    const queue = new RecordingJobQueue();
    const clock = new FakeClock(new Date("2026-11-10T03:00:00.000Z"));
    const logger: Logger = { info: () => {}, warn: () => {}, error: () => {} };
    const deleted: number[] = [];
    const handle = await startIdempotencyCleanup(
      queue,
      { db: {} as never, clock },
      logger,
      true,
      async () => {
        deleted.push(4);
        return 4;
      },
    );

    expect(queue.jobs).toHaveLength(1);
    expect(queue.jobs[0]).toMatchObject({
      queue: "maintenance",
      options: { jobId: "idempotency-cleanup-498411" },
    });

    await queue.handler?.({}, { id: queue.jobs[0]!.options.jobId!, attempt: 1 });

    expect(deleted).toEqual([4]);
    expect(queue.jobs[1]).toMatchObject({
      queue: "maintenance",
      options: { delayMs: 60 * 60 * 1000, jobId: "idempotency-cleanup-498412" },
    });
    await handle.stop();
  });

  test("runs once without scheduling delayed jobs in local mode", async () => {
    const queue = new RecordingJobQueue();
    const clock = new FakeClock();
    const logger: Logger = { info: () => {}, warn: () => {}, error: () => {} };
    let runs = 0;
    await startIdempotencyCleanup(queue, { db: {} as never, clock }, logger, false, async () => {
      runs++;
      return 0;
    });

    await queue.handler?.({}, { id: queue.jobs[0]!.options.jobId!, attempt: 1 });

    expect(runs).toBe(1);
    expect(queue.jobs).toHaveLength(1);
  });
});
