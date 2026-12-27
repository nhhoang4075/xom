# Adapter tests

Purpose: prove that every adapter follows its port's contract, and cover adapter-only behaviour (boot rules, Redis storage, retry and retention timing). Run with `bun test packages/adapters`.

## Test files

| File | Covers |
| --- | --- |
| `adapters.test.ts` | Runs each shared contract against the adapters that need no Redis. Also: `UnreachableCollabGateway` refuses both calls and `createAdapters` returns it as `collab`; `EddsaTokenSigner` (round trip, tampering, rotation, env rules), ids, mailers (console and Resend), identity (Google URLs and token flow, fake, boot rules), `appEnv`, `requireSecret`, `createAdapters`, `MemoryRateLimiter` headers, `RedisRateLimiter` key storage, `MemoryJobQueue` (`delayMs`, duplicate `jobId`), `MemoryEventBus` `retryDelayMs`, `createObjectStore` boot rules, and the `DiskObjectStore` GET signature (expiry, tampered fields, a `:` moved between fields, other secret, `needsSignedGet`). |
| `notifier-create-adapters.test.ts` | `createNotifier` fake selection and production VAPID checks, plus the `createAdapters` notifier selection. |
| `fake-media-client.test.ts` | `FakeMediaClient`: simulated people with their subscriptions, the coloured box with a name, and a device error. |
| `frame-rate-watch.test.ts` | `FrameRateWatch`: 24 FPS stays, 23 FPS and a stalled camera are too slow, start-up and hidden time are not measured. |
| `r2-object-store.test.ts` | `R2ObjectStore`: runs `testObjectStoreContract` against an offline S3 client mock, plus SigV4 URL params, `put` with `Cache-Control`, empty-file `readHead`, and `createObjectStore`/`createR2ObjectStore` fail-closed env checks. |
| `recorder.test.ts` | Runs the LiveKit SDK against a loopback Twirp fixture, verifies the R2 MP4 request and stop, and checks environment selection, error handling and empty disk files. |
| `reward-cap-store.test.ts` | `MemoryRewardCapStore`, `createRewardCapStore` boot rules, and `RedisRewardCapStore` (when `TEST_REDIS_URL` is set). |
| `presence-store.test.ts` | `MemoryPresenceStore` status changes and 90-second expiry, Redis hash operations and expiry, and production adapter selection. |
| `redis-create-adapters.test.ts` | `createAdapters` with Redis: one client shared by the rate limiter, event bus, user topic and job queue, and `close()` shuts it down. It never publishes or enqueues, because those would hit the real `bus:activity` stream and the default BullMQ prefix on the shared Redis. |
| `redis-event-bus.test.ts` | Redis-only event bus behaviour: XADD fields, retry until success, retry delay measured from the failure, takeover from a dead consumer, `stop()` cutting a blocking read, one subscription per group and consumer, `close()`, age retention and ceiling trimming with warnings, dead-letter path (5 deliveries by default and configurable), corrupt payloads, error text cut, groups isolated from each other, and full-jitter timing (cap, `random` 0.5 and 0). |
| `redis-job-queue.test.ts` | Redis-only BullMQ behaviour, which the shared contract cannot check. |
| `user-topic.test.ts` | The in-memory UserTopic delivers `chat:message` (including image ID lists) and `notification:created` to all subscribers and stops per user. Factory selection and Redis channel subscription and publication are checked without a real Redis connection. |
| `redis-support.ts` | Shared helper for Redis tests: `TEST_REDIS_URL`, one client and a unique `namespace` per run, cleanup of only that run's keys by pattern, and never `FLUSHALL`. Tests are skipped when `TEST_REDIS_URL` is not set. |

## Shared contracts

Each file exports a function that runs a `describe` for any adapter passed in.

| File | Port | Notes |
| --- | --- | --- |
| `clock-contract.ts` | `Clock` | Any clock must pass it (`wallClock`, `FakeClock`). |
| `id-generator-contract.ts` | `IdGenerator` | UUID form and token length. |
| `identity-contract.ts` | `IdentityProvider` | Both Google and fake providers. |
| `mailer-contract.ts` | `Mailer` | The link points to `/auth/verify`, per `spec/03 §4` and decision A7. |
| `media-contract.ts` | `MediaProvider` | Fake and LiveKit return a `ws(s)` url and a token that differs per room and user. The LiveKit JWT (identity, name, room, `canPublish`, expiry of 600 s, HS256 signature), the removal request (cutoff in seconds, a missing participant is success) and `createMedia` boot rules are in `adapters.test.ts`. |
| `recorder-contract.ts` | `Recorder` | Start and stop by egress ID, zone rooms only, UUIDv7 recording keys. |
| `object-store-contract.ts` | `ObjectStore` | Presigned PUT and GET, head, bounded `readHead`, delete, traversal. |
| `rate-limiter-contract.ts` | `RateLimiter` | Needs a clock placed at the start of a 60-second window. Uses `namespace` so parallel runs on the same Redis do not collide. Values come from `spec/05 §6`. |
| `event-bus-contract.ts` | `EventBus` | Fixtures are valid `focus.ended` events (envelope of `spec/04 §13`: `busEventId` UUIDv7, `type`, `v: 1`, `t`, `spaceId` or null, `data`) and `zone.entered`, used to test type filters. |
| `job-queue-contract.ts` | `JobQueue` | Both queues. |
| `token-signer-contract.ts` | `TokenSigner` | EdDSA with claims, audience, expiry and public keys (`spec/05 §2`). |

## Testing notes

- Timing tests use real sleeps of a few hundred milliseconds. They check that nothing comes back before the delay and that the event does arrive after it.
- Redis tests use their own namespace and clean up only their own keys.
- Test names are English, like the code.
