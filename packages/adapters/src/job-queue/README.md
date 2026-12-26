# Job queue adapters

Purpose: run one-off background jobs (for example reminders scheduled for later) per named queue. Development and tests run jobs at once in memory; staging and production use BullMQ on Redis.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `memory.ts` | `MemoryJobQueue` (options `MemoryJobQueueOptions`, types `EnqueuedJob`, `FailedJob`). | `JobQueue` (`@xom/core/ports/job-queue`) |
| `bullmq.ts` | `BullMqJobQueue` (options `BullMqJobQueueOptions`). | `JobQueue` |

## Shared rules

- `enqueue` with the same `jobId` is ignored while that job is still waiting. Once it completes, the same `jobId` can be enqueued again.
- `remove(queue, jobId)` drops a job that has not started. It does nothing for an unknown job or one that is already running.
- Jobs in a queue run one at a time.
- A queue with no handler holds its jobs until `process` registers one.
- `maxAttempts` counts all runs, including the first. Default 3.
- `delayMs` is passed on. The memory queue records it but does not wait.

## Memory queue

- "Runs immediately": `enqueue` runs the handler in the next microtask and does not wait `delayMs`. `enqueued` lists every accepted job for tests, in order, excluding duplicates.
- A failed run is retried at once, up to `maxAttempts`. After the last failure the job goes to `failed`, and a failed duplicate `jobId` can be enqueued again.
- `drain()` waits for queued jobs and running handlers, including retries.

## BullMQ queue

- `delayMs` becomes BullMQ's `delay`. `maxAttempts` becomes `attempts`, with exponential backoff from `backoffMs` (default 1000 ms).
- `jobId` is encoded as `j-` plus `encodeURIComponent(jobId)`. BullMQ rejects `:` and integer-only ids, and the port accepts any string such as `remind:m-4`. The worker decodes it back. BullMQ's own numeric ids pass through unchanged.
- Completed jobs are removed. Failed jobs are kept for inspection for 7 days, at most 1000 of them. Enqueuing the same `jobId` again removes an old failed job, as the memory queue does.
- `process(queue, handler)` starts one BullMQ `Worker` per queue with concurrency 1, on a connection BullMQ duplicates from the shared client. `stop()` closes the worker and waits for the running job. One handler per queue per process.
- Queue names must not contain `:` (BullMQ rule).
- Key prefix defaults to `bull` (BullMQ's default), and can be changed only in tests.
- `spec/_decisions.md` limits BullMQ to internal jobs.
- `close()` closes the shared client only when `ownsRedis` is true.

## Failure modes

- A handler error retries until `maxAttempts`, then the job is failed.
- Redis outages keep the worker connection retrying (`maxRetriesPerRequest: null`, see `redis/`).

## Testing

`test/job-queue-contract.ts` runs for both queues in `test/adapters.test.ts`. The memory-only tests there cover `delayMs` being recorded and duplicate `jobId` handling. `test/redis-job-queue.test.ts` covers BullMQ-only behaviour. It needs `TEST_REDIS_URL`.
