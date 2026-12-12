# jobs

Purpose: background jobs of the worker that run through the `JobQueue` port instead of the event bus.

## Files

| File | Responsibility |
| --- | --- |
| `idempotency-cleanup.ts` | `startIdempotencyCleanup`: processes queue `idempotency-cleanup`, which deletes `idempotency_keys` older than 24 hours through `deleteExpiredIdempotencyKeys`. It runs once at startup and, when `repeatsCleanup(appEnv)` is true (`APP_ENV=production`, which staging also uses), re-enqueues itself at the next full hour with a job id per hour so restarts and several workers never double the schedule. |
| `gathering-close.ts` | Schedules a close check for each persisted zone exit after the dip tolerance and a one-second World flush grace. The visit ID deduplicates each job. The worker also scans due PostgreSQL checks at startup and once a second to recover checks left by early jobs or failed deliveries. |
| `reward-cleanup.ts` | Deletes expired zero-Xu decisions and completed gathering checks in batches. Runs at startup and schedules one job per hour. |

## Testing

`apps/worker/test/jobs/idempotency-cleanup.test.ts` covers the startup run, the hourly re-enqueue, the local single run and the 24-hour boundary of the delete.
