# User topic adapters

Purpose: deliver `chat:message` DMs and `notification:created` messages to every world process with a connection for the user. The payload uses existing realtime messages, and the Redis channel is `pubsub:user:{userId}`.

## Files

| File | Implements | Behaviour |
| --- | --- | --- |
| `memory.ts` | `MemoryUserTopic` | In-process pub/sub for development and tests. Subscribers receive a parsed copy of either UserTopic message. `subscriberCount(userId)` supports lifecycle tests. |
| `redis.ts` | `RedisUserTopic` | Publishes with the shared ioredis client. One duplicated client subscribes to active user channels; the last handler for a user unsubscribes that channel. Invalid payloads are ignored. |

## Lifecycle

`createUserTopic` selects Redis when `REDIS_URL` is set and `USER_TOPIC` is unset. Without Redis, development and tests use memory. Production requires Redis. `close()` stops the subscriber before the shared client closes.

## Testing

`test/user-topic.test.ts` covers both message types, in-memory delivery and factory selection without Redis. `apps/world/test/world.test.ts` checks two server instances sharing the fake.
