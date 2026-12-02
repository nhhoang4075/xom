# Worker tests

Purpose: check the consumer registry and the bus dispatch in `src/consumer.ts`. No database is used.

## Files

| File | What it checks |
| --- | --- |
| `consumer.test.ts` | `registerConsumers` rejects duplicate names and empty `types`. `startConsumers` on `MemoryEventBus`: each event reaches only consumers of its type, in group `worker`; a failing consumer gets the event again while the other consumer still runs; an empty registry does not subscribe. |

## Notes

- The tests use a fake `Logger` (silent) and a dummy `db` object, because no consumer touches the database yet.
- Test events are built by hand with `busEventId` from `Bun.randomUUIDv7()`.
