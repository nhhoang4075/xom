# Event bus adapters

Purpose: publish domain events and deliver each one to every consumer group at least once. Development and tests use an in-memory bus; staging and production use Redis Streams. Both pass the same contract test.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `memory.ts` | `MemoryEventBus` (options `MemoryEventBusOptions`, dead letters `MemoryDeadLetter`). | `EventBus` (`@xom/core/ports/event-bus`) |
| `redis.ts` | `RedisEventBus` (options `RedisEventBusOptions`). Stream `bus:activity` by default. | `EventBus` |

## Shared behaviour

- `publish` encodes the event with `toStreamFields` from `@xom/protocol/bus`, which validates it. An invalid event throws and nothing is published.
- `publish(event, { deduplicate: true })` appends an event once during the retention window, using `busEventId` by default. Set `deduplicationKey` when retried envelopes have new event IDs but represent the same action. Use deduplication when retrying publication after a durable write. Consumer delivery remains at least once.
- Handlers receive a copy parsed with `parseStreamFields`, never the publisher's object.
- Each group sees every event. Consumers in the same group share the events, so each event goes to one consumer at a time, and each consumer handles its events in order.
- A group created later also sees the events still kept in the stream, as with `XGROUP CREATE ... 0`. Events published before a worker starts are not lost.
- The event is acked after the handler resolves. A handler error (or a corrupt payload) sends it back for redelivery.
- Delivery is at least once. Receivers must deduplicate by `busEventId`.
- After `maxDeliveries` total deliveries (default 5), the event is dead-lettered and treated as acked. Error text is cut to 500 characters.
- `types` filters per consumer. Filtered-out events are acked without calling the handler.
- `stop()` stops new deliveries and waits for the event in progress.

## Memory bus

- Retries wait a fixed `retryDelayMs` (default 20 ms), with no backoff. Fine for tests only.
- Events kept for groups created later are capped at `maxLen` (default 10 000), cut by count, not by age.
- Dead letters are readable with `deadLetters()`. `onDeadLetter` is called for each one (default: nothing).

## Redis bus

- `publish`: `XADD bus:activity MINID [~] <now - retentionMs> * type <type> payload <json>`. Retention is by age (default 7 days) so a slow worker does not lose reward events. Redis cannot set MINID and MAXLEN together, so a separate safety ceiling runs: `XLEN` after each XADD, and `XTRIM MAXLEN` only when the length is over `maxEntries` (default 500 000). `exactTrim` picks exact (`=`) over approximate (`~`) trimming (default approximate). Lost entries are reported through `onOverflow` (default `console.warn`), at most once per `overflowWarnIntervalMs` (default 60 s), with the counts added up.
- Idempotent publication reserves `<stream>:published:<busEventId>` and appends to the stream in one Lua operation. The reservation expires after the stream retention period.
- `subscribe`: `XGROUP CREATE ... 0 MKSTREAM`. Each consumer loops on its own connection from `duplicate()`: `XAUTOCLAIM` for pending events idle for at least `retryCapMs`, otherwise `XREADGROUP ... BLOCK blockMs >` (default 2000 ms). `sleepWhenIdle` uses `BLOCK 0`, leaving the reader blocked without periodic commands. While the group has pending entries, a timer wakes the reader to reclaim them; startup performs a reclaim scan, and each delivered entry is followed by another scan. `stop()` disconnects the blocked reader and cancels the retry timer. World and collab opt in; worker keeps the default.
- Retry uses full jitter: after failure `k`, the delay is random in `0..min(retryCapMs, retryBaseMs × 2^(k-1))` (defaults 30 s base, 10 min cap). The delay is applied by moving the entry's idle clock with `XCLAIM ... IDLE (retryCapMs - delay) JUSTID`, so no Redis side state exists. The retry state lives only in the pending list. A consumer that dies mid-way delays redelivery by at most the cap and loses nothing. In sleep mode, retry polling runs only while `XPENDING` reports unfinished entries.
- Delivery count comes from `XPENDING`. `XCLAIM JUSTID` does not increase it.
- Dead letter: a MULTI writes `<stream>:dead` (original fields plus `error`, `deliveries`, `failedAt`, `originalId`, `group`) and acks the entry in the main stream, so the event is never in neither place. The dead stream is capped at `deadMaxLen` (default 5000). `onDeadLetter` is called (default `console.warn`).
- Corrupt payloads follow the same path as handler errors.
- `close()` closes the shared client only when `ownsRedis` is true. Otherwise `SharedRedis.close` does it.

## Failure modes

- Redis errors in the subscribe loop pause for `min(blockMs, 200)` ms and retry.
- A handler that never succeeds ends in `<stream>:dead` after `maxDeliveries`, not as an endless loop.

## Testing

`test/event-bus-contract.ts` runs for both buses in `test/adapters.test.ts`: publish and delivery, groups, filters, dead letters, stop. `test/redis-event-bus.test.ts` covers Redis-only behaviour (XADD fields, takeover after a dead consumer, stop during a blocking read, close, age and ceiling retention, the dead-letter path, full-jitter timing). It needs `TEST_REDIS_URL`.
