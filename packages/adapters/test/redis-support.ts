import { afterAll } from "bun:test";
import { Queue } from "bullmq";
import { SharedRedis } from "#src/redis/client.ts";
import type { JobQueueInspector } from "./job-queue-contract.ts";

export const TEST_REDIS_URL = process.env.TEST_REDIS_URL || undefined;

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
