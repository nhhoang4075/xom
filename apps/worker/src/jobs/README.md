# jobs

Purpose: background jobs of the worker that run through the `JobQueue` port instead of the event bus.

## Files

| File | Responsibility |
| --- | --- |
| `idempotency-cleanup.ts` | `startIdempotencyCleanup`: processes queue `idempotency-cleanup`, which deletes `idempotency_keys` older than 24 hours through `deleteExpiredIdempotencyKeys`. It runs once at startup and, when `repeatsCleanup(appEnv)` is true (`APP_ENV=production`, which staging also uses), re-enqueues itself at the next full hour with a job id per hour so restarts and several workers never double the schedule. |
| `file-cleanup.ts` | `startFileCleanup`: processes queue `file-cleanup`, which runs `purgeExpiredFiles` (spec/06 §6): files soft-deleted more than 30 days ago and uploads left without `completed_at` for more than 24 hours lose their R2 object and their row, in batches of 100. Same schedule as `idempotency-cleanup.ts`: once at startup, then hourly when `repeatsCleanup(appEnv)` is true, with one job id per hour. |
| `gathering-close.ts` | Schedules a close check for each persisted zone exit after the dip tolerance and a one-second World flush grace. The visit ID deduplicates each job. The worker also scans due PostgreSQL checks at startup and once a second to recover checks left by early jobs or failed deliveries. |
| `meetup-clock.ts` | `scheduleMeetupClock` enqueues a reminder job at `reminderAt(startsAt)` and one at a meetup's `startsAt` (each skipped once it has passed), and one at its `endsAt` on queue `meetup-clock`, with job id `meetup:<kind>:<meetupId>:<at>`; `startMeetupClockJob` runs them through `runMeetupClock`, which writes the `meetup_starting` notifications and publishes `meetup.reminded`, or publishes `meetup.started` / `meetup.ended`, only when the meetup is not cancelled and its stored time still equals the job's `at`, so a job left by an edit does nothing. |
| `reward-cleanup.ts` | Deletes expired zero-Xu decisions and completed gathering checks in batches. Runs at startup and schedules one job per hour. |

## Testing

`apps/worker/test/jobs/file-cleanup.test.ts` covers the startup run, the hourly re-enqueue and the local single run of the file cleanup; the purge itself is tested against Postgres in `packages/services/test/files/files.test.ts`. `apps/worker/test/jobs/idempotency-cleanup.test.ts` covers the startup run, the hourly re-enqueue, the local single run and the 24-hour boundary of the delete.
