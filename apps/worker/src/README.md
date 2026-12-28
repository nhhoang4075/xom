# apps/worker

Purpose: reads the EventBus as consumer group `worker` and applies worker rules, including chat mention notifications and Web Push delivery. Every database read or write goes through `packages/services`. Spec: `spec/03-architecture.md` §2, §4 and §6, `spec/04-realtime.md` §13.

## Files

| File | Responsibility |
| --- | --- |
| `main.ts` | Entry point: loads config, opens the DB, creates the bus, starts the consumers, and stops them on SIGINT/SIGTERM. |
| `consumer.ts` | Consumer contract (`Consumer`, `defineConsumer`), the registry (`registerConsumers`), and the single bus subscription (`startConsumers`). |
| `consumers/index.ts` | Registers the gathering, whiteboard reward, chat mention and notification push consumers. |
| `consumers/chat-mention-notifier.ts` | Consumes `chat.sent` and creates in-app mention notifications through `packages/services`. |
| `consumers/notification-push-notifier.ts` | Consumes `notification.created` and `notification.push_requested`, checks account, member, and available per-space presence settings, and sends each recipient notification through `Notifier`. |
| `logger.ts` | Console implementation of the core `Logger` port (prefix `[worker]`). |
| `jobs/idempotency-cleanup.ts` | Deletes `idempotency_keys` older than 24 hours: once at startup, and hourly when `APP_ENV=production` (staging included) (queue `idempotency-cleanup`). |
| `jobs/file-cleanup.ts` | Deletes the R2 object and the row of files soft-deleted more than 30 days ago and of uploads not completed within 24 hours (spec/06 §6): once at startup, and hourly when `APP_ENV=production` (queue `file-cleanup`). |
| `consumers/recap-notifier.ts` | Consumes `gathering.ended`, `focus.ended` and `meetup.ended` and sends `recap_ready` through `packages/services`. |
| `jobs/gathering-close.ts` | Checks gathering closure after the dip tolerance using the persisted zone exit time. |
| `config/` | Startup configuration (`README.md` in that folder). |

## Delivery model

- One subscription for the whole worker: group `worker`, consumer name from `WORKER_CONSUMER` (default `worker-1`), and `types` equal to the union of all consumers' `types`. The bus does not need one subscription per consumer, because an event that one consumer filters out is still acked for the group.
- For each event, `startConsumers` calls every consumer whose `types` include `event.type`, in registration order. A consumer that throws does not stop the others. After all of them have run, the first error is thrown, so the bus redelivers the event. Consumers that already succeeded run again on redelivery, so every consumer must be idempotent: key its writes on `event.busEventId` or a key derived from it. Mention notifications use `mention:{chatMessageId}:{userId}`.
- `registerConsumers` throws on a duplicate `name` and on a consumer with no `types`. An empty `types` would mean "every type" to the bus.
- Push sends carry the stable `pushDeliveryId`, `kind`, and `data`; the browser uses the delivery id as its tag to collapse redeliveries and uses the focus check identifiers for the check-in action. Failed sends are logged and do not fail event delivery. A 404 or 410 is logged with the subscription id and the expired row is deleted through `packages/services`.
- With no consumers, `startConsumers` logs a warning and does not subscribe at all.

## Startup rules

- `createEventBus` (in `@xom/adapters`) decides the bus: `EVENT_BUS=redis` needs `REDIS_URL`; `memory` is allowed only in `dev` and `test`. Without `EVENT_BUS` outside dev/test, startup throws, so there is no silent fallback to the in-memory bus.
- Process signals: SIGINT/SIGTERM wait for the event being handled (`handle.stop`), then close the bus and the DB.
- An in-memory bus holds no socket, so `main.ts` keeps the process alive with a 60 s interval until a signal arrives.
- `unhandledRejection` and `uncaughtException` are logged, not fatal.

## Testing

See `test/README.md`.
