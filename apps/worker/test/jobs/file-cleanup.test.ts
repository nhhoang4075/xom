import { describe, expect, test } from "bun:test";
import { FakeClock } from "@xom/adapters";
import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import type { Logger } from "@xom/core/ports/logger";
import { startFileCleanup } from "#src/jobs/file-cleanup.ts";

class RecordingJobQueue implements JobQueue {
  jobs: { queue: string; data: unknown; options: JobOptions }[] = [];
  handler: JobHandler | null = null;

  async enqueue(queue: string, data: unknown, options: JobOptions = {}): Promise<void> {
    this.jobs.push({ queue, data, options });
  }

  async remove(): Promise<void> {}

  async process(_queue: string, handler: JobHandler): Promise<JobWorkerHandle> {
    this.handler = handler;
    return { stop: async () => {} };
  }
}

const deps = (clock: FakeClock) => ({ db: {} as never, clock, objectStore: {} as never });

describe("file cleanup job", () => {
  test("runs on startup, logs what it purged and schedules the next hourly sweep", async () => {
    const queue = new RecordingJobQueue();
    const clock = new FakeClock(new Date("2026-11-10T03:00:00.000Z"));
    const logged: unknown[] = [];
    const logger: Logger = { info: (_message, meta) => logged.push(meta), warn: () => {}, error: () => {} };
    const handle = await startFileCleanup(queue, deps(clock), logger, true, async () => ({
      trashed: 2,
      abandoned: 1,
    }));

    expect(queue.jobs).toEqual([
      { queue: "file-cleanup", data: {}, options: { jobId: "file-cleanup-498411" } },
    ]);
    await queue.handler?.({}, { id: "file-cleanup-498411", attempt: 1 });

    expect(logged).toEqual([{ trashed: 2, abandoned: 1 }]);
    expect(queue.jobs[1]).toMatchObject({
      queue: "file-cleanup",
      options: { delayMs: 60 * 60 * 1000, jobId: "file-cleanup-498412" },
    });
    await handle.stop();
  });

  test("runs once without scheduling delayed jobs in local mode", async () => {
    const queue = new RecordingJobQueue();
    const logger: Logger = { info: () => {}, warn: () => {}, error: () => {} };
    let runs = 0;
    await startFileCleanup(queue, deps(new FakeClock()), logger, false, async () => {
      runs++;
      return { trashed: 0, abandoned: 0 };
    });

    await queue.handler?.({}, { id: queue.jobs[0]?.options.jobId ?? "", attempt: 1 });

    expect(runs).toBe(1);
    expect(queue.jobs).toHaveLength(1);
  });
});
