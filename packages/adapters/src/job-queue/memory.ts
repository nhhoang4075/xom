import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";

export type MemoryJobQueueOptions = {
  maxAttempts?: number;
};

export type EnqueuedJob = {
  id: string;
  queue: string;
  data: unknown;
  delayMs: number | undefined;
};

export type FailedJob = EnqueuedJob & { attempts: number; error: unknown };

type Pending = EnqueuedJob;

export class MemoryJobQueue implements JobQueue {
  private readonly maxAttempts: number;
  private readonly all: EnqueuedJob[] = [];
  private readonly failedJobs: FailedJob[] = [];
  private readonly handlers = new Map<string, JobHandler>();
  private readonly waiting = new Map<string, Pending[]>();
  private readonly chains = new Map<string, Promise<void>>();
  private readonly activeIds = new Set<string>();
  private seq = 0;

  constructor(options: MemoryJobQueueOptions = {}) {
    this.maxAttempts = Math.max(1, options.maxAttempts ?? 3);
  }

  enqueued(): readonly EnqueuedJob[] {
    return this.all;
  }

  failed(): readonly FailedJob[] {
    return this.failedJobs;
  }

  async drain(): Promise<void> {
    await Promise.all([...this.chains.values()]);
  }

  async enqueue(queue: string, data: unknown, options: JobOptions = {}): Promise<void> {
    const json = JSON.stringify(data);
    if (json === undefined) throw new Error("Job data must be JSON-serializable");
    const id = options.jobId ?? `${queue}:${++this.seq}`;
    const key = `${queue}\u0000${id}`;
    if (options.jobId !== undefined && this.activeIds.has(key)) return;
    this.activeIds.add(key);
    const job: Pending = { id, queue, data: JSON.parse(json), delayMs: options.delayMs };
    this.all.push(job);
    if (this.handlers.has(queue)) this.schedule(queue, job);
    else this.waiting.set(queue, [...(this.waiting.get(queue) ?? []), job]);
  }

  async remove(queue: string, jobId: string): Promise<void> {
    const waiting = this.waiting.get(queue);
    if (!waiting?.some((job) => job.id === jobId)) return;
    this.waiting.set(
      queue,
      waiting.filter((job) => job.id !== jobId),
    );
    this.activeIds.delete(`${queue}\u0000${jobId}`);
  }

  async process(queue: string, handler: JobHandler): Promise<JobWorkerHandle> {
    if (this.handlers.has(queue)) throw new Error(`Queue "${queue}" already has a handler in this process`);
    this.handlers.set(queue, handler);
    for (const job of this.waiting.get(queue) ?? []) this.schedule(queue, job);
    this.waiting.delete(queue);
    return {
      stop: async () => {
        if (this.handlers.get(queue) === handler) this.handlers.delete(queue);
        await this.chains.get(queue);
      },
    };
  }

  private schedule(queue: string, job: Pending): void {
    const prev = this.chains.get(queue) ?? Promise.resolve();
    const next = prev.then(() => this.run(queue, job));
    this.chains.set(queue, next);
  }

  private async run(queue: string, job: Pending): Promise<void> {
    const handler = this.handlers.get(queue);
    if (!handler) {
      this.waiting.set(queue, [...(this.waiting.get(queue) ?? []), job]);
      return;
    }
    let lastError: unknown;
    for (let attempt = 1; attempt <= this.maxAttempts; attempt++) {
      try {
        await handler(JSON.parse(JSON.stringify(job.data)), { id: job.id, attempt });
        this.activeIds.delete(`${queue}\u0000${job.id}`);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    this.failedJobs.push({ ...job, attempts: this.maxAttempts, error: lastError });
    this.activeIds.delete(`${queue}\u0000${job.id}`);
  }
}
