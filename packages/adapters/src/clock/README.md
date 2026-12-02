# Clock adapters

Purpose: implementations of the `Clock` port: the real wall clock and a settable clock for tests.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `wall-clock.ts` | `systemClock`: `now()` returns `new Date()`. Used by `createAdapters`. Renamed from `system.ts` because the file name did not say what it does. | `Clock` |
| `fake.ts` | `FakeClock`: `now()`, `set(date)`, `advance(ms)`. Starts at `2026-10-18T03:00:00.000Z` unless a date is passed. | `Clock` |

## Notes

- `FakeClock.now()` returns a copy of the stored date. Changing the returned `Date` does not move the clock.
- Rate limiters and the disk object store take a `Clock`, so tests drive window and expiry logic with `FakeClock` instead of sleeping.

## Testing

`test/clock-contract.ts` is the shared contract, run for each clock.
