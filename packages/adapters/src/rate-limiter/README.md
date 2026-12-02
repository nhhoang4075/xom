# Rate limiter adapters

Purpose: count requests per key in a fixed time window and block the ones over the limit. Development and tests keep counters in memory; staging and production keep them in Redis so that all processes share them.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `memory.ts` | `MemoryRateLimiter`: fixed windows in a `Map`. `clear()` resets it for tests. | `RateLimiter` (`@xom/core/ports/rate-limiter`) |
| `redis.ts` | `RedisRateLimiter(redis: SharedRedis, clock, ownsRedis)`: the same windows, stored in Redis. | `RateLimiter` |

## Rules (both adapters)

- Fixed window: the window index is `floor(now / windowMs)`. The counter resets when the next window starts.
- Policy values follow `spec/05 §6`, for example `"user";q=120;w=60`.
- `RateLimit-Policy` and `RateLimit` headers follow draft-ietf-httpapi-ratelimit-headers revision -11.
- A blocked request still counts toward the window. `retryAfterMs` is the time left in the window, at least 1000 ms.
- `cost` consumes several units at once.

## Memory details

- Expired entries are removed by a cleanup that is skipped while fewer than 500 entries exist and less than 10 seconds have passed since the last run. Once the map holds 500 or more entries, cleanup runs on every call. The code comment says "at most once per 10 seconds"; the code runs it more often when the map is large. See the report for this discrepancy.

## Redis details

- One Lua script runs `INCRBY` and sets `PEXPIRE` only when the key has no TTL. Increment and expiry are atomic, so a process that dies in between leaves no key without a TTL.
- Key: `ratelimit:{req.key}:{windowIndex}`. `req.key` already includes scope and id.
- The TTL is the rest of the window plus 1000 ms of slack, so clock differences between machines do not drop the key early.
- `close()` closes the shared client only when `ownsRedis` is true.

## Testing

`test/rate-limiter-contract.ts` runs for both adapters: the first request reports headers, the `spec/05 §6` example (`r=87;t=34`), blocking with `retryAfterMs`, reset at the next window, cost, separate keys and window lengths, and 50 parallel requests against a limit of 20 allow exactly 20. The Redis key-expiry test and memory header tests are in `test/adapters.test.ts`. The Redis tests need `TEST_REDIS_URL`.
