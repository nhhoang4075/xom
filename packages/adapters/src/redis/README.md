# Redis client

Purpose: one `ioredis` client per process, shared by the event bus, user topic, job queue and rate limiter. Subscriptions and blocking work use duplicated connections.

## Files

| File | Provides |
| --- | --- |
| `client.ts` | `RedisClient` (the `ioredis` type), `createRedisClient(url)`, and `SharedRedis` (lazy singleton with `close()`). |
| `zone-rhythm-store.ts` | `RedisZoneRhythmStore` | Reads, writes and expires the `rhythm:{zoneId}` hashes per spec/06 §5. |

## Rules

- `createRedisClient` sets `maxRetriesPerRequest: null`. BullMQ workers wait for jobs, and `XREADGROUP BLOCK` needs the same behaviour.
- `lazyConnect: true`: building an adapter opens no connection until the first command.
- `SharedRedis.client` creates the client on first use and throws `Redis client is closed` after `close()`.
- `SharedRedis.close()` waits for pending commands, then sends `QUIT`. If the client was never connected (`wait` or `end`) it disconnects instead. If `QUIT` fails it disconnects. Calling it more than once is safe.
- Adapters that need a subscriber or blocking connection (the user topic, event bus `XREADGROUP BLOCK` loop, and BullMQ workers) call `client.duplicate()` rather than opening a new connection from the URL.
- Only the owner closes the shared client. `createAdapters` closes the event bus, user topic and job queue first, then the shared client.

## Testing

Covered through `test/redis-*.test.ts` and the Redis branches of `test/adapters.test.ts`. All need `TEST_REDIS_URL`; without it they are skipped.
