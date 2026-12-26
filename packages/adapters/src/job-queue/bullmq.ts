import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import { Queue, Worker } from "bullmq";
import type { SharedRedis } from "#src/redis/client.ts";

export type BullMqJobQueueOptions = {
  maxAttempts?: number;
  backoffMs?: number;
  prefix?: string;
  ownsRedis?: boolean;
};

const KEEP_FAILED = { age: 7 * 24 * 3600, count: 1000 };

const ID_PREFIX = "j-";

function toBullJobId(jobId: string): string {
  return ID_PREFIX + encodeURIComponent(jobId);
}

function fromBullJobId(id: string | undefined): string {
  if (id === undefined) return "";
  return id.startsWith(ID_PREFIX) ? decodeURIComponent(id.slice(ID_PREFIX.length)) : id;
}

export class BullMqJobQueue implements JobQueue {
  private readonly maxAttempts: number;
  private readonly backoffMs: number;
  private readonly prefix: string | undefined;
  private readonly ownsRedis: boolean;
  private readonly queues = new Map<string, Queue>();
  private readonly workers = new Map<string, Worker>();
  private closed = false;

  constructor(
    private readonly redis: SharedRedis,
    options: BullMqJobQueueOptions = {},
  ) {
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 3);
    this.backoffMs = options.backoffMs ?? 1000;
    this.prefix = options.prefix;
    this.ownsRedis = options.ownsRedis ?? false;
  }

  async enqueue(queue: string, data: unknown, options: JobOptions = {}): Promise<void> {
    if (JSON.stringify(data) === undefined) throw new Error("Job data must be JSON-serializable");
    const q = this.queue(queue);
    const jobId = options.jobId === undefined ? undefined : toBullJobId(options.jobId);
    if (jobId !== undefined) {
      const previous = await q.getJob(jobId);
      if (previous && (await previous.isFailed())) await previous.remove();
    }
    await q.add(queue, data, {
      ...(jobId === undefined ? {} : { jobId }),
      ...(options.delayMs === undefined ? {} : { delay: options.delayMs }),
      attempts: this.maxAttempts,
      backoff: { type: "exponential", delay: this.backoffMs },
      removeOnComplete: true,
      removeOnFail: KEEP_FAILED,
    });
  }

  async remove(queue: string, jobId: string): Promise<void> {
    await this.queue(queue).remove(toBullJobId(jobId));
  }

  async process(queue: string, handler: JobHandler): Promise<JobWorkerHandle> {
    if (this.closed) throw new Error("JobQueue is closed");
    if (this.workers.has(queue)) throw new Error(`Queue "${queue}" already has a handler in this process`);
    const worker = new Worker(
      queue,
      (job) => handler(job.data, { id: fromBullJobId(job.id), attempt: job.attemptsMade + 1 }),
      {
        connection: this.redis.client,
        concurrency: 1,
        ...(this.prefix === undefined ? {} : { prefix: this.prefix }),
      },
    );
    this.workers.set(queue, worker);
    await worker.waitUntilReady();
    let stopping: Promise<void> | null = null;
    return {
      stop: () => {
        stopping ??= (async () => {
          await worker.close();
          if (this.workers.get(queue) === worker) this.workers.delete(queue);
        })();
        return stopping;
      },
    };
  }

  async close(): Promise<void> {
    this.closed = true;
    await Promise.all([...this.workers.values()].map((w) => w.close()));
    this.workers.clear();
    await Promise.all([...this.queues.values()].map((q) => q.close()));
    this.queues.clear();
    if (this.ownsRedis) await this.redis.close();
  }

  private queue(name: string): Queue {
    if (this.closed) throw new Error("JobQueue is closed");
    let q = this.queues.get(name);
    if (!q) {
      q = new Queue(name, {
        connection: this.redis.client,
        ...(this.prefix === undefined ? {} : { prefix: this.prefix }),
      });
      this.queues.set(name, q);
    }
    return q;
  }
}
