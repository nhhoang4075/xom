import { describe, expect, test } from "bun:test";
import type { JobQueue } from "@xom/core/ports/job-queue";

async function until(cond: () => boolean, what: string, timeoutMs = 2000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 2));
  }
}

/**
 * Cách test nhìn vào một hàng đợi mà port không cho thấy. Mỗi adapter tự cài: bản bộ nhớ đọc danh sách của nó, bản BullMQ hỏi Redis.
 * `queues` là tên các hàng mà test đã dùng.
 */
export type JobQueueInspector = {
  /** Chờ tới khi mọi job của các hàng đó đã chạy xong hẳn: không còn job chờ, đang chạy hay hẹn thử lại. */
  settle(...queues: string[]): Promise<void>;
  /** Các job của hàng `queue` đã dùng hết số lần thử mà vẫn lỗi. */
  failed(queue: string): Promise<readonly { queue: string; id: string; attempts: number }[]>;
};

/**
 * Bộ contract test tái sử dụng cho port {@link JobQueue} (spec/03 §4: mỗi port có một bộ contract test chạy cho mọi adapter).
 * Phần chung của mọi adapter, theo đề bài issue #104: enqueue rồi handler nhận đúng dữ liệu; `jobId` chống trùng khi job còn chờ và
 * cho xếp lại khi đã xong hay đã thất bại hẳn; handler lỗi thì thử lại tối đa `maxAttempts` (3) lần chạy rồi vào danh sách thất bại.
 * Những gì khác nhau giữa "chạy ngay" (bộ nhớ) và hẹn giờ thật (BullMQ) với `delayMs` nằm ở test riêng của từng adapter.
 *
 * `makeQueue` trả về hàng đợi mới và bộ kiểm tra của nó, với `maxAttempts` bằng 3 và khoảng chờ thử lại nhỏ (≤ 50 ms).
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
      await new Promise((r) => setTimeout(r, 50));
      expect(seen).toEqual([{ x: 2 }]);
      await h.stop();
    });

    test("job.id is the jobId given to enqueue, even when it contains a colon", async () => {
      const { queue } = makeQueue();
      const ids: string[] = [];
      const h = await queue.process("meetup-reminder", async (_data, job) => void ids.push(job.id));
      await queue.enqueue("meetup-reminder", { meetupId: "m-6" }, { jobId: "remind:m-6" });
      await queue.enqueue("meetup-reminder", { meetupId: "m-7" }, { jobId: "12345" });
      await until(() => ids.length === 2, "both jobs handled");
      expect(ids).toEqual(["remind:m-6", "12345"]);
      await h.stop();
    });

    test("jobId deduplicates while the job is still waiting", async () => {
      const { queue, inspect } = makeQueue();
      // No handler yet, so the first job is still waiting.
      await queue.enqueue("meetup-reminder", { meetupId: "m-4" }, { jobId: "remind:m-4" });
      await queue.enqueue("meetup-reminder", { meetupId: "m-4" }, { jobId: "remind:m-4" });
      await queue.enqueue("meetup-reminder", { meetupId: "m-5" }, { jobId: "remind:m-5" });
      const seen: unknown[] = [];
      const h = await queue.process("meetup-reminder", async (data) => void seen.push(data));
      await inspect.settle("meetup-reminder");
      expect(seen).toEqual([{ meetupId: "m-4" }, { meetupId: "m-5" }]);
      await h.stop();
    });

    test("after a job with a jobId has finished, the same jobId can be enqueued again", async () => {
      const { queue, inspect } = makeQueue();
      const seen: unknown[] = [];
      const h = await queue.process("meetup-reminder", async (data) => void seen.push(data));
      await queue.enqueue("meetup-reminder", { n: 1 }, { jobId: "remind:m-8" });
      await inspect.settle("meetup-reminder");
      await queue.enqueue("meetup-reminder", { n: 2 }, { jobId: "remind:m-8" });
      await inspect.settle("meetup-reminder");
      expect(seen).toEqual([{ n: 1 }, { n: 2 }]);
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
      await inspect.settle("flaky");
      expect(attempts).toEqual([1, 2, 3]);
      expect(await inspect.failed("flaky")).toEqual([{ queue: "flaky", id: "flaky-1", attempts: 3 }]);
      await h.stop();
    });

    test("a job that used up its attempts does not block enqueueing the same jobId again", async () => {
      const { queue, inspect } = makeQueue();
      let fail = true;
      const attempts: number[] = [];
      const h = await queue.process("flaky", async (_data, job) => {
        attempts.push(job.attempt);
        if (fail) throw new Error("boom");
      });
      await queue.enqueue("flaky", { n: 1 }, { jobId: "flaky-2" });
      await inspect.settle("flaky");
      expect(attempts).toEqual([1, 2, 3]);
      fail = false;
      await queue.enqueue("flaky", { n: 1 }, { jobId: "flaky-2" });
      await inspect.settle("flaky");
      expect(attempts).toEqual([1, 2, 3, 1]);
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
      await inspect.settle("flaky");
      await new Promise((r) => setTimeout(r, 100));
      expect(attempts).toEqual([1, 2]);
      expect(await inspect.failed("flaky")).toEqual([]);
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
