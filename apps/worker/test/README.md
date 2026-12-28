# Worker tests

Purpose: check the worker consumer registry, bus dispatch, chat mention notifications and push delivery.

## Files

| File | What it checks |
| --- | --- |
| `consumer.test.ts` | `registerConsumers` rejects duplicate names and empty `types`. `startConsumers` on `MemoryEventBus`: each event reaches only consumers of its type, in group `worker`; a failing consumer gets the event again while the other consumer still runs; an empty registry does not subscribe. |
| `consumers/rewards.test.ts` | End-to-end worker test on real Postgres with `MemoryEventBus` and `MemoryJobQueue`: `zone.left` closes ended gatherings (+15 Xu split 12/3) and `collab.contributed` rewards `collab_contribution` (+5 Xu split 4/1). An ended event pays `meetup_on_time` and `meetup_hosted` once. |
| `jobs/file-cleanup.test.ts` | `startFileCleanup` runs at startup, logs the purged counts and re-enqueues at the next full hour with a per-hour job id; in local mode it runs once. The purge itself is tested in `packages/services/test/files/files.test.ts`. |
| `chat-mention-notifier.test.ts` | `chat.sent` version 2 dispatch, mention recipients, sender exclusion, mentionAll audiences, account and member settings, payload contents, dedupe keys and replay behavior. |
| `space-event-notifier.test.ts` | Member join, reward, completed quest, area unlock and opened vote recipients, settings, payloads, dedupe keys and replay behavior. |
| `join-request-notifier.test.ts` | Recipients of `join.requested` and `join.resolved`, muted xóm, push-only settings, no notification for `cancelled`, dedupe on replay. |

## Notes

- `consumer.test.ts` uses a fake `Logger` and a dummy `db`. Notification tests run migrations against their named `xom_test_*` database and drop it after the suite.
| `jobs/meetup-recaps.test.ts` | Attendees hear about their recap within 30 seconds after the end, once with several workers. |
| `consumers/notification-push-notifier.test.ts` | Push settings, focus check-in settings and IDs, own-action exclusion, `muteSpace`, matching web display text and targets, 404/410 cleanup, failed sends and replay payload ids. |

## Notes

- `consumer.test.ts` and `consumers/notification-push-notifier.test.ts` use fake ports and no database. The mention notifier test uses `${TEST_DB_NAME ?? "xom_worker_test"}_notif_mention` and drops that database after the suite.
- Test events are built by hand with `busEventId` from `Bun.randomUUIDv7()`.
