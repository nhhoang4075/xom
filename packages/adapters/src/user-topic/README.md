# User topic adapters

Purpose: deliver each `chat:message` DM to every world process with a connection for either participant. The payload is the existing realtime message, and the Redis channel is `pubsub:user:{userId}`.

## Files

| File | Implements | Behaviour |
| --- | --- | --- |
| `memory.ts` | `MemoryUserTopic` | In-process pub/sub for development and tests. Subscribers receive a parsed copy of the message. `subscriberCount(userId)` supports lifecycle tests. |
| `redis.ts` | `RedisUserTopic` | Publishes with the shared ioredis client. One duplicated client subscribes to active user channels; the last handler for a user unsubscribes that channel. Invalid payloads are ignored. |

## Lifecycle

`createUserTopic` selects Redis when `REDIS_URL` is set and `USER_TOPIC` is unset. Without Redis, development and tests use memory. Production requires Redis. `close()` stops the subscriber before the shared client closes.

## Testing

`test/user-topic.test.ts` covers the in-memory port behaviour and factory selection without Redis. `apps/world/test/world.test.ts` checks two server instances sharing the fake.
