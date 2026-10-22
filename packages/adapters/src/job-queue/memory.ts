import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";

/** Tuỳ chọn của {@link MemoryJobQueue}. */
export type MemoryJobQueueOptions = {
  /** Tổng số lần chạy tối đa của một job gồm cả lần đầu, theo nghĩa `attempts` của BullMQ (mặc định 3: chạy lần đầu rồi thử lại tối đa 2 lần). */
  maxAttempts?: number;
};

/** Bản ghi một job đã xếp hàng, để test kiểm tra (ví dụ `delayMs` đã được truyền). */
export type EnqueuedJob = {
  id: string;
  queue: string;
  data: unknown;
  /** `delayMs` do bên gọi truyền; bản bộ nhớ ghi nhận nhưng không chờ. */
  delayMs: number | undefined;
};

/** Một job đã dùng hết số lần thử mà vẫn lỗi. */
export type FailedJob = EnqueuedJob & { attempts: number; error: unknown };

type Pending = EnqueuedJob;

/**
 * JobQueue trong bộ nhớ cho dev/test (spec/03 §4: `JobQueue` | BullMQ | chạy ngay).
 *
 * - "Chạy ngay": `enqueue` xếp job rồi chạy handler của hàng đó ở microtask kế tiếp, không chờ `delayMs`. `delayMs` vẫn
 *   được ghi nhận trong {@link MemoryJobQueue.enqueued} để test thấy bên gọi đã truyền giờ hẹn đúng. Chưa có handler cho hàng
 *   thì job chờ tới khi `process` đăng ký.
 * - `jobId` chống trùng khi job còn chờ (chưa xong, chưa thất bại hẳn); xong rồi thì xếp lại được.
 * - Handler ném lỗi thì thử lại ngay, tối đa `maxAttempts` lần chạy (mặc định 3); hết lần mà vẫn lỗi thì job vào
 *   {@link MemoryJobQueue.failed}.
 * - Mỗi hàng chạy tuần tự từng job. {@link MemoryJobQueue.drain} chờ mọi job đang chạy xong.
 */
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

  /** Mọi job đã được nhận (không tính job bị bỏ vì trùng `jobId`), theo thứ tự xếp. */
  enqueued(): readonly EnqueuedJob[] {
    return this.all;
  }

  /** Các job đã hết số lần thử mà vẫn lỗi. */
  failed(): readonly FailedJob[] {
    return this.failedJobs;
  }

  /** Chờ mọi job đã xếp và đang có handler chạy xong (kể cả lần thử lại). */
  async drain(): Promise<void> {
    await Promise.all([...this.chains.values()]);
  }

  async enqueue(queue: string, data: unknown, options: JobOptions = {}): Promise<void> {
    const json = JSON.stringify(data);
    if (json === undefined) throw new Error("Job data must be JSON-serializable");
    const id = options.jobId ?? `${queue}:${++this.seq}`;
    const key = `${queue}\u0000${id}`;
    if (options.jobId !== undefined && this.activeIds.has(key)) return; // duplicate while still pending
    this.activeIds.add(key);
    const job: Pending = { id, queue, data: JSON.parse(json), delayMs: options.delayMs };
    this.all.push(job);
    if (this.handlers.has(queue)) this.schedule(queue, job);
    else this.waiting.set(queue, [...(this.waiting.get(queue) ?? []), job]);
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
      // Worker stopped before this job ran: keep it for the next `process`.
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
