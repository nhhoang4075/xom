# Worker tests

Purpose: check the worker consumer registry, bus dispatch, and chat mention notifications.

## Files

| File | What it checks |
| --- | --- |
| `consumer.test.ts` | `registerConsumers` rejects duplicate names and empty `types`. `startConsumers` on `MemoryEventBus`: each event reaches only consumers of its type, in group `worker`; a failing consumer gets the event again while the other consumer still runs; an empty registry does not subscribe. |
| `consumers/rewards.test.ts` | End-to-end worker test on real Postgres with `MemoryEventBus` and `MemoryJobQueue`: `zone.left` closes ended gatherings (+15 Xu split 12/3) and `collab.contributed` rewards `collab_contribution` (+5 Xu split 4/1). |
| `chat-mention-notifier.test.ts` | Mention recipients, sender exclusion, mentionAll audiences, account and member settings, payload contents, dedupe keys and replay behavior. |

## Notes

- `consumer.test.ts` uses a fake `Logger` and a dummy `db`. The mention notifier test runs migrations against `xom_test_notif_mention` and drops that database after the suite.
- Test events are built by hand with `busEventId` from `Bun.randomUUIDv7()`.
