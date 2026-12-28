# jobs

Purpose: background jobs of the worker that run through the `JobQueue` port or poll PostgreSQL instead of the event bus.

## Files

| File | Responsibility |
| --- | --- |
| `idempotency-cleanup.ts` | `startIdempotencyCleanup`: processes queue `idempotency-cleanup`, which deletes `idempotency_keys` older than 24 hours through `deleteExpiredIdempotencyKeys`. It runs once at startup and, when `repeatsCleanup(appEnv)` is true (`APP_ENV=production`, which staging also uses), re-enqueues itself at the next full hour with a job id per hour so restarts and several workers never double the schedule. |
| `file-cleanup.ts` | `startFileCleanup`: processes queue `file-cleanup`, which runs `purgeExpiredFiles` (spec/06 §6): files soft-deleted more than 30 days ago and uploads left without `completed_at` for more than 24 hours lose their R2 object and their row, in batches of 100. Same schedule as `idempotency-cleanup.ts`: once at startup, then hourly when `repeatsCleanup(appEnv)` is true, with one job id per hour. |
| `gathering-close.ts` | Schedules a close check for each persisted zone exit after the dip tolerance and a one-second World flush grace. The visit ID deduplicates each job. The worker scans due PostgreSQL checks at startup and once a second. If it cannot load checks or persist their retry schedule, it backs off from five seconds up to five minutes. |
| `meetup-recaps.ts` | Every 10 seconds, tells the attendees of events that ended in the last minute that their recap draft is ready, to meet the 30 seconds of F-SOC-05. `consumers/recap-notifier.ts` covers later ones from `meetup.ended`. |
| `meetup-attendance.ts` | At startup and every 30 seconds, records attendance for each ended event that has none through `recordAttendance`, then publishes `meetup.ended`. Every poll publishes all events of the last seven days again; the stable ID makes the bus keep one, so a crash between the two steps loses nothing. PostgreSQL holds the pending work, so restarts, failures and several workers need no queue. One failing event does not stop the others and is retried on the next poll. |
| `meetup-reminder.ts` | Processes queue `meetup-reminder` through `remindMeetup`, one delayed job per occurrence at `reminderAt(startsAt)`. Every 15 seconds it also enqueues reminders due within a minute, or overdue while the event has not started, which covers events saved before the deployment, a lost bus event, a worker outage and the memory queue that ignores delays. It skips reminders this process already handled, and events last saved after their reminder point, which get no reminder. The job id holds the event and its start time, so nothing is doubled. |
| `recording-cleanup.ts` | Runs `purgeExpiredRecordings` on startup and hourly in production. Each run schedules its successor before attempting storage operations. |
| `vote-close.ts` | Every 30 seconds runs `closeDueVotes`: settles votes past their deadline and drops passed votes that stayed unbought for 7 days. |
| `reward-cleanup.ts` | Deletes expired zero-Xu decisions and completed gathering checks in batches. Runs at startup and schedules one job per hour. |

## Testing

`apps/worker/test/jobs/file-cleanup.test.ts` covers the startup run, the hourly re-enqueue and the local single run of the file cleanup; the purge itself is tested against Postgres in `packages/services/test/files/files.test.ts`. `apps/worker/test/jobs/idempotency-cleanup.test.ts` covers the startup run, the hourly re-enqueue, the local single run and the 24-hour boundary of the delete.
