import { expect, test } from "bun:test";
import { FakeClock, MemoryJobQueue } from "@xom/adapters";
import type { JobHandler, JobOptions, JobQueue } from "@xom/core/ports/job-queue";
import { startRecordingCleanup } from "#src/jobs/recording-cleanup.ts";

const deps = {
  db: {} as never,
  clock: new FakeClock(new Date("2026-11-10T03:15:00Z")),
  objectStore: {} as never,
};
const logger = { info: () => {}, error: () => {}, warn: () => {} };

test("local recording cleanup runs once at startup", async () => {
  const queue = new MemoryJobQueue();
  let runs = 0;
  const handle = await startRecordingCleanup(queue, deps, logger, false, async () => {
    runs++;
    return { purged: 1 };
  });
  await queue.drain();
  expect(runs).toBe(1);
  expect(queue.enqueued()).toHaveLength(1);
  await handle.stop();
});

test("production recording cleanup schedules the next hour even when storage fails", async () => {
  const jobs: JobOptions[] = [];
  let run: JobHandler | undefined;
  const queue: JobQueue = {
    async process(_, handler) {
      run = handler;
      return { stop: async () => {} };
    },
    async remove() {},
    async enqueue(name, _, options = {}) {
      expect(name).toBe("recording-cleanup");
      jobs.push(options);
    },
  };
  const handle = await startRecordingCleanup(queue, deps, logger, true, async () => {
    throw new Error("Storage unavailable");
  });
  expect(jobs).toEqual([{ jobId: "recording-cleanup-498411" }]);
  await expect(run!({}, { id: jobs[0]!.jobId!, attempt: 1 })).rejects.toThrow("Storage unavailable");
  expect(jobs[1]).toEqual({ jobId: "recording-cleanup-498412", delayMs: 45 * 60000 });
  await handle.stop();
});
