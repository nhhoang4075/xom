import { describe, expect, test } from "bun:test";
import { Queue } from "bullmq";
import { BullMqJobQueue } from "#src/index.ts";
import { until } from "./event-bus-contract.ts";
import { TEST_REDIS_URL, useTestRedis } from "./redis-support.ts";

// Behaviour that only exists on real BullMQ (the shared JobQueue contract runs in adapters.test.ts). Needs TEST_REDIS_URL.
if (TEST_REDIS_URL) {
  const { redis, namespace } = useTestRedis((ns) => [`${ns}:*`]);
  let n = 0;
  const setup = (options: { maxAttempts?: number; backoffMs?: number } = {}) => {
    const prefix = `${namespace}:bull-extra${++n}`;
    const queue = new BullMqJobQueue(redis, { backoffMs: 20, prefix, ...options });
    const inspect = new Queue("meetup-reminder", { connection: redis.client, prefix });
    return { queue, inspect };
  };

  describe("BullMqJobQueue on BullMQ", () => {
    test("delayMs becomes opts.delay and the job waits as delayed (10 minutes before an event => 600000 ms)", async () => {
      const { queue, inspect } = setup();
      await queue.enqueue("meetup-reminder", { meetupId: "m-2" }, { delayMs: 600_000, jobId: "remind:m-2" });
      const job = await inspect.getJob("j-remind%3Am-2");
      expect(job?.opts.delay).toBe(600_000);
      expect(job?.opts.jobId).toBe("j-remind%3Am-2");
      expect(await job?.getState()).toBe("delayed");
      await queue.close();
    });

    test("maxAttempts is the total number of runs: BullMQ opts.attempts, with an exponential backoff", async () => {
      const { queue, inspect } = setup({ maxAttempts: 4, backoffMs: 20 });
      await queue.enqueue("meetup-reminder", { meetupId: "m-3" }, { delayMs: 600_000 });
      const [job] = await inspect.getDelayed();
      expect(job?.opts.attempts).toBe(4);
      expect(job?.opts.backoff).toEqual({ type: "exponential", delay: 20 });
      await queue.close();
    });

    test("a delayed job is held back until its delay has passed", async () => {
      const { queue } = setup();
      const at: number[] = [];
      const h = await queue.process("meetup-reminder", async () => void at.push(Date.now()));
      const enqueuedAt = Date.now();
      await queue.enqueue("meetup-reminder", { meetupId: "m-9" }, { delayMs: 400 });
      await new Promise((r) => setTimeout(r, 250));
      expect(at).toEqual([]);
      await until(() => at.length === 1, "delayed job ran", 3000);
      expect((at[0] ?? 0) - enqueuedAt).toBeGreaterThanOrEqual(390);
      await h.stop();
      await queue.close();
    });

    test("data that is not JSON is refused", async () => {
      const { queue } = setup();
      await expect(queue.enqueue("meetup-reminder", undefined)).rejects.toThrow("JSON");
      await queue.close();
    });

    test("one handler per queue per process; it can be registered again after stop()", async () => {
      const { queue } = setup();
      const h = await queue.process("meetup-reminder", async () => {});
      await expect(queue.process("meetup-reminder", async () => {})).rejects.toThrow("already has a handler");
      await h.stop();
      await (await queue.process("meetup-reminder", async () => {})).stop();
      await queue.close();
    });

    test("close() stops the workers that are still running and refuses further work", async () => {
      const { queue } = setup();
      let finished = false;
      let started = false;
      await queue.process("meetup-reminder", async () => {
        started = true;
        await new Promise((r) => setTimeout(r, 60));
        finished = true;
      });
      await queue.enqueue("meetup-reminder", {});
      await until(() => started, "job started");
      await queue.close();
      expect(finished).toBe(true);
      await expect(queue.enqueue("meetup-reminder", {})).rejects.toThrow("closed");
    });
  });
}
