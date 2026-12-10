# Reward cap store adapters

Purpose: store daily and weekly reward counters (`cap:{userId}:{yyyymmdd}:{reason}`, `cap:{userId}:{yyyyww}:{reason}`, `cap:{userId}:{yyyymmdd}:coins`) with fixed TTLs (`spec/06` §5).

## Files

| File | Implements | Port |
| --- | --- | --- |
| `memory.ts` | `MemoryRewardCapStore`: in-memory counter map with expiry via `Clock`, for dev and tests. | `RewardCapStore` (`@xom/core/ports/reward-cap-store`) |
| `redis.ts` | `RedisRewardCapStore`: atomic `INCRBY` + `EXPIRE` via Lua on `SharedRedis`, with optional test namespace prefix. | `RewardCapStore` |
