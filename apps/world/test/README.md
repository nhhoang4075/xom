# World tests

Purpose: check the realtime server end to end and the tick timer on its own.

## Files

| File | What it checks | Database |
| --- | --- | --- |
| `tick-scheduler.test.ts` | `createTickScheduler`: tick `n` runs at `start + n × TICK_MS`; lateness does not accumulate; delay is `max(0, due − now)`; more than 5 ticks late resets the start instead of bursting; `stop` prevents further ticks. Uses a fake timer and clock. | none |
| `world.test.ts` | Real `startWorld` on `Bun.serve` port 0. Groups: health and `loadConfig`; zones written with the space; two members (snapshot, deltas, zone lock and knock); upgrade security (single-use token, 401 cases, removed or banned member, Origin, token of another space); frames and abuse (oversized frame, `payload_too_large`, garbage bytes, pong `tick`/`late`/`slackMs`, text frames 1003, `not_joined`, protocol mismatch, join and silence timeouts, rate limit); clientMsgId dedup and zone visits; DMs; second tab and reconnect in grace; empty-space disposal and shutdown. | yes |
| `zone-access.test.ts` | Real world server with an event bus: a `zone.configured` event with `accessChanged` reloads `zone_access` and sends `zone:access_changed` to the affected user. | yes |
| `member-left.test.ts` | A `member.left` BusEvent closes that user's connection in that space within 2 s, for each bus available (memory, and Redis when `TEST_REDIS_URL` is set). | yes |

## Setup

- Database: `world.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_world`, recreated on each run and dropped at the end. `member-left.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_evict`.
- Admin connection: `TEST_DATABASE_ADMIN_URL` (default `postgres://localhost:5432/postgres`) is used to create and drop the databases.
- Time: a `FakeClock` drives game time. The tick is run by hand (`tickOnce`) and the timers are off (`timers: false`), so the suite does not sleep for game time. The only real waits are a few milliseconds for loopback frames.
- Ports: the server uses port 0 and reads the assigned port back, so no fixed port is used.
- Origin used by the tests: `http://web.test`.
