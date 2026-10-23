import { afterAll } from "bun:test";
import { Queue } from "bullmq";
import { SharedRedis } from "#src/redis/client.ts";
import type { JobQueueInspector } from "./job-queue-contract.ts";

/** URL của Redis thật dùng cho test (CI đặt sẵn; trên máy: `TEST_REDIS_URL=redis://localhost:6379`). Không có thì bỏ qua test Redis. */
export const TEST_REDIS_URL = process.env.TEST_REDIS_URL || undefined;

/**
 * Một lần chạy test trên Redis thật: client dùng chung và `namespace` duy nhất cho mọi key/stream/queue của lần chạy này, để
 * chạy song song không đụng nhau và dọn được đúng phần của mình (không bao giờ FLUSHALL). Gọi trong thân `describe`/file test.
 * `patterns` là các mẫu SCAN (có `*`) của key cần xoá sau khi chạy xong; mẫu nào cũng phải chứa `namespace`.
 */
export function useTestRedis(patterns: (namespace: string) => string[]) {
  if (!TEST_REDIS_URL) throw new Error("TEST_REDIS_URL is not set");
  const namespace = `test-${Bun.randomUUIDv7()}`;
  const redis = new SharedRedis(TEST_REDIS_URL);
  afterAll(async () => {
    for (const pattern of patterns(namespace)) {
      if (!pattern.includes(namespace)) throw new Error(`Refusing to delete keys with pattern "${pattern}"`);
      const keys: string[] = [];
      let cursor = "0";
      do {
        const [next, batch] = await redis.client.scan(cursor, "MATCH", pattern, "COUNT", 500);
        cursor = next;
        keys.push(...batch);
      } while (cursor !== "0");
      if (keys.length > 0) await redis.client.del(...keys);
    }
    await redis.close();
  });
  return { url: TEST_REDIS_URL, redis, namespace };
}

/** Cách đọc trạng thái hàng BullMQ thật cho {@link testJobQueueContract}: `prefix` phải trùng với `prefix` của adapter đang thử. */
export function bullMqInspector(redis: SharedRedis, prefix: string): JobQueueInspector {
  const queues = new Map<string, Queue>();
  const queue = (name: string) => {
    let q = queues.get(name);
    if (!q) {
      q = new Queue(name, { connection: redis.client, prefix });
      queues.set(name, q);
    }
    return q;
  };
  return {
    async settle(...names) {
      const start = Date.now();
      for (;;) {
        let busy = 0;
        for (const name of names) {
          const counts = await queue(name).getJobCounts("waiting", "active", "delayed", "prioritized");
          busy += Object.values(counts).reduce((sum, n) => sum + n, 0);
        }
        if (busy === 0) return;
        if (Date.now() - start > 5000) throw new Error(`timed out waiting for queues to settle: ${names}`);
        await new Promise((r) => setTimeout(r, 10));
      }
    },
    async failed(name) {
      const jobs = await queue(name).getFailed();
      return jobs.map((j) => ({
        queue: name,
        id: decodeURIComponent((j.id ?? "").replace(/^j-/, "")),
        attempts: j.attemptsMade,
      }));
    },
  };
}
