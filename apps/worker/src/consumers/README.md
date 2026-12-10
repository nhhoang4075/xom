# Consumers

Purpose: one file per consumer that the worker runs. `index.ts` exports the list `consumers` that `main.ts` registers.

## Files

| File | Responsibility |
| --- | --- |
| `index.ts` | Exports the `consumers` array registered by `main.ts`. |
| `gathering-rewards.ts` | `gatheringRewardsConsumer`: listens to `zone.left`, closes ended gatherings via `closeEndedGatherings`, and enqueues a delayed `gathering-close` job when a gathering is still within the 2-minute dip tolerance. |
| `collab-rewards.ts` | `collabRewardsConsumer`: listens to `collab.contributed` and rewards participants of matching closed gatherings once per gathering. |

## Adding a consumer

1. Create one file here, built with `defineConsumer` from `#src/consumer.ts`. Give it a unique `name` and a non-empty `types` list of BusEvent types from `@xom/protocol/bus`.
2. Make `handle` idempotent: record the `busEventId` it has applied and skip events it has already seen (the record must be written through `packages/services`). Redelivery is normal (see `../README.md`).
3. Let `handle` throw on failure, so the event is redelivered. Do not swallow the error.
4. Add the consumer to the `consumers` array in `index.ts`.
5. Do all DB writes through `packages/services`; the worker does not import `drizzle-orm`.

## Open work

The TODO kept in `index.ts` (spec/03 §6, spec/02 §3.4; issue #104) lists the first planned consumer, `focus.ended`. It needs daily data that the spec has not yet defined (Redis `cap:*` keys), so it is not built.

## Testing

No consumer exists to test yet. The registry and dispatch are tested in `test/consumer.test.ts`.
