import { describe, expect, test } from "bun:test";
import type { JobQueue } from "@xom/core/ports/job-queue";

async function until(cond: () => boolean, what: string, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

/** Phần chỉ adapter bộ nhớ có (spec/03 §4: JobQueue bộ nhớ "chạy ngay"): xem job đã nhận, job thất bại, chờ chạy xong. */
export type JobQueueInspector = {
  enqueued(): readonly { queue: string; id: string; data: unknown; delayMs: number | undefined }[];
  failed(): readonly { queue: string; id: string; attempts: number }[];
  drain(): Promise<void>;
};

/**
 * Bộ contract test tái sử dụng cho port {@link JobQueue} (spec/03 §4: mỗi port có một bộ contract test chạy cho mọi adapter).
 * Theo đề bài issue #104: enqueue rồi handler nhận đúng dữ liệu; `delayMs` được ghi nhận; `jobId` chống trùng khi job còn chờ;
 * handler lỗi thì thử lại tối đa `maxAttempts` (3) lần chạy rồi vào danh sách thất bại.
 *
 * `makeQueue` trả về hàng đợi mới và bộ kiểm tra của nó, với `maxAttempts` bằng 3.
 */
export function testJobQueueContract(
  name: string,
  makeQueue: () => { queue: JobQueue; inspect: JobQueueInspector },
) {
  describe(`JobQueue contract: ${name}`, () => {
    test("enqueue then the handler of that queue receives the JSON data and attempt 1", async () => {
      const { queue } = makeQueue();
      const seen: { data: unknown; attempt: number; id: string }[] = [];
      const h = await queue.process("meetup-reminder", async (data, job) => {
        seen.push({ data, attempt: job.attempt, id: job.id });
      });
      await queue.enqueue("meetup-reminder", { meetupId: "m-1", minutesBefore: 10 });
      await until(() => seen.length === 1, "job handled");
      expect(seen[0]?.data).toEqual({ meetupId: "m-1", minutesBefore: 10 });
      expect(seen[0]?.attempt).toBe(1);
      expect(typeof seen[0]?.id).toBe("string");
      await h.stop();
    });

    test("jobs of other queues are not delivered to this handler", async () => {
      const { queue } = makeQueue();
      const seen: unknown[] = [];
      const h = await queue.process("a", async (data) => void seen.push(data));
      await queue.enqueue("b", { x: 1 });
      await queue.enqueue("a", { x: 2 });
      await until(() => seen.length === 1, "job of queue a handled");
      expect(seen).toEqual([{ x: 2 }]);
      await h.stop();
    });

    test("delayMs is recorded (10 minutes before an event => 600000 ms)", async () => {
      const { queue, inspect } = makeQueue();
      await queue.enqueue("meetup-reminder", { meetupId: "m-2" }, { delayMs: 600_000 });
      await queue.enqueue("meetup-reminder", { meetupId: "m-3" });
      const jobs = inspect.enqueued();
      expect(jobs.map((j) => j.delayMs)).toEqual([600_000, undefined]);
      expect(jobs.map((j) => j.data)).toEqual([{ meetupId: "m-2" }, { meetupId: "m-3" }]);
    });

    test("jobId deduplicates while the job is still waiting", async () => {
      const { queue, inspect } = makeQueue();
      // No handler yet, so the first job is still waiting.
      await queue.enqueue("meetup-reminder", { meetupId: "m-4" }, { jobId: "remind:m-4" });
      await queue.enqueue("meetup-reminder", { meetupId: "m-4" }, { jobId: "remind:m-4" });
      await queue.enqueue("meetup-reminder", { meetupId: "m-5" }, { jobId: "remind:m-5" });
      expect(inspect.enqueued().length).toBe(2);
      const seen: unknown[] = [];
      const h = await queue.process("meetup-reminder", async (data) => void seen.push(data));
      await inspect.drain();
      expect(seen).toEqual([{ meetupId: "m-4" }, { meetupId: "m-5" }]);
      await h.stop();
    });

    test("a failing handler is retried up to 3 attempts, then the job is recorded as failed", async () => {
      const { queue, inspect } = makeQueue();
      const attempts: number[] = [];
      const h = await queue.process("flaky", async (_data, job) => {
        attempts.push(job.attempt);
        throw new Error("boom");
      });
      await queue.enqueue("flaky", { n: 1 }, { jobId: "flaky-1" });
      await inspect.drain();
      expect(attempts).toEqual([1, 2, 3]);
      expect(inspect.failed().map((f) => ({ queue: f.queue, id: f.id, attempts: f.attempts }))).toEqual([
        { queue: "flaky", id: "flaky-1", attempts: 3 },
      ]);
      await h.stop();
    });

    test("a job that succeeds on a retry is not recorded as failed and not run again", async () => {
      const { queue, inspect } = makeQueue();
      const attempts: number[] = [];
      const h = await queue.process("flaky", async (_data, job) => {
        attempts.push(job.attempt);
        if (job.attempt < 2) throw new Error("boom");
      });
      await queue.enqueue("flaky", { n: 2 });
      await inspect.drain();
      expect(attempts).toEqual([1, 2]);
      expect(inspect.failed()).toEqual([]);
      await h.stop();
    });

    test("stop() waits for the running job", async () => {
      const { queue } = makeQueue();
      let started = false;
      let finished = false;
      const h = await queue.process("slow", async () => {
        started = true;
        await new Promise((r) => setTimeout(r, 50));
        finished = true;
      });
      await queue.enqueue("slow", {});
      await until(() => started, "job started");
      await h.stop();
      expect(finished).toBe(true);
    });
  });
}
