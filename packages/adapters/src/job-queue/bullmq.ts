import type { JobHandler, JobOptions, JobQueue, JobWorkerHandle } from "@xom/core/ports/job-queue";
import { Queue, Worker } from "bullmq";
import type { SharedRedis } from "#src/redis/client.ts";

/** Tuỳ chọn của {@link BullMqJobQueue}. */
export type BullMqJobQueueOptions = {
  /** Tổng số lần chạy tối đa của một job gồm cả lần đầu, đúng nghĩa `attempts` của BullMQ (mặc định 3), giống {@link MemoryJobQueue}. */
  maxAttempts?: number;
  /** Khoảng chờ cơ sở trước lần thử lại, tính bằng mili-giây; tăng gấp đôi sau mỗi lần lỗi (backoff luỹ thừa của BullMQ). Mặc định 1000. */
  backoffMs?: number;
  /** Tiền tố mọi key của BullMQ. Mặc định `bull` (của BullMQ); chỉ đổi trong test để mỗi test có key riêng. */
  prefix?: string;
  /** Đóng luôn client dùng chung khi `close()` (khi hàng đợi tự dựng client riêng, không chia sẻ với adapter khác). Mặc định false. */
  ownsRedis?: boolean;
};

/** Job thất bại hẳn được giữ lại bấy nhiêu giây (và tối đa bấy nhiêu job) để điều tra. */
const KEEP_FAILED = { age: 7 * 24 * 3600, count: 1000 };

/** Tiền tố của `jobId` do bên gọi đặt, để không bao giờ là số nguyên thuần (BullMQ cấm id số nguyên). */
const ID_PREFIX = "j-";

/** BullMQ cấm dấu `:` và id số nguyên trong `jobId`, còn port cho phép chuỗi tuỳ ý (ví dụ `remind:m-4`): mã hoá sang dạng BullMQ chấp nhận. */
function toBullJobId(jobId: string): string {
  return ID_PREFIX + encodeURIComponent(jobId);
}

/** Ngược lại của {@link toBullJobId}; id BullMQ tự sinh (số nguyên) giữ nguyên. */
function fromBullJobId(id: string | undefined): string {
  if (id === undefined) return "";
  return id.startsWith(ID_PREFIX) ? decodeURIComponent(id.slice(ID_PREFIX.length)) : id;
}

/**
 * JobQueue bằng BullMQ trên Redis (spec/03 §4: `JobQueue` | BullMQ; spec/_decisions.md: BullMQ chỉ cho job nội bộ), chạy chung bộ
 * contract test với {@link MemoryJobQueue}.
 *
 * - `enqueue`: `delayMs` thành `opts.delay`; `jobId` thành `opts.jobId` (mã hoá, xem {@link toBullJobId}) nên cùng `jobId` trong một hàng
 *   chỉ xếp một lần khi job còn chờ. Job xong thì bị xoá (`removeOnComplete`), nên xếp lại cùng `jobId` được; job thất bại hẳn được giữ để
 *   điều tra nhưng bị xoá khi xếp lại cùng `jobId`, giống bản bộ nhớ.
 * - `maxAttempts` thành `opts.attempts` (tổng số lần chạy gồm lần đầu), backoff luỹ thừa từ `backoffMs`.
 * - `process`: một `Worker` BullMQ cho mỗi hàng, chạy tuần tự từng job (concurrency 1) trên kết nối chặn riêng (BullMQ tự `duplicate()`
 *   client dùng chung). `stop()` đóng worker và chờ job đang chạy xong. Mỗi hàng chỉ một handler trong một tiến trình.
 * - Tên hàng không được chứa dấu `:` (luật của BullMQ).
 */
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
      // A job that used up its attempts is kept for inspection but must not block the same jobId forever.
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
          await worker.close(); // waits for the running job
          if (this.workers.get(queue) === worker) this.workers.delete(queue);
        })();
        return stopping;
      },
    };
  }

  /** Dừng mọi worker và đóng các hàng của adapter này. Client dùng chung chỉ bị đóng khi adapter sở hữu nó (`ownsRedis`); không thì đó là việc của {@link SharedRedis.close}. */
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
