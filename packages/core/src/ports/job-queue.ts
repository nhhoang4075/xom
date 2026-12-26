export type JobOptions = {
  delayMs?: number;
  jobId?: string;
};

export type JobHandler = (data: unknown, job: { id: string; attempt: number }) => Promise<void>;

export type JobWorkerHandle = {
  stop(): Promise<void>;
};

export interface JobQueue {
  enqueue(queue: string, data: unknown, options?: JobOptions): Promise<void>;

  remove(queue: string, jobId: string): Promise<void>;

  process(queue: string, handler: JobHandler): Promise<JobWorkerHandle>;
}
