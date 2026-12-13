# Adapters: package root

Purpose: the public surface of `@xom/adapters` (`index.ts`), the factories that choose and build every adapter from environment variables (`create-adapters.ts`), the environment helpers (`env.ts`), and the shared base64url encoder (`base64url.ts`).

## Files

| File | Implements or provides | Port |
| --- | --- | --- |
| `index.ts` | Barrel of the package. Re-exports every adapter module, plus `AppEnv`, `appEnv`, `Env`, `requireSecret` from `env.ts` (not `need` or `isLocal`). | all |
| `create-adapters.ts` | `createMailer`, `createHumanCheck`, `createMedia`, `createRecorder`, `createNotifier`, `createPresenceStore`, `createIdentityProvider`, `createObjectStore`, `createR2ObjectStore`, `createRateLimiter`, `createRewardCapStore`, `createEventBus`, `createUserTopic`, `createJobQueue`, `createAdapters`, and the `Adapters` bundle passed to the services' `Deps`. | all |
| [`recorder/`](recorder/README.md) | LiveKit room composite to a private R2 MP4, or an empty file on local disk. Call `createRecorder(env)` separately from the shared bundle. | `Recorder` |
| `user-topic/memory.ts`, `user-topic/redis.ts` | In-memory and Redis pub/sub for a user's realtime `chat:message` payload. | `UserTopic` |
| `collab-gateway/http.ts` | `HttpCollabGateway(baseUrl, secret, timeoutMs = 3000)`: calls the internal routes of apps/collab (`openUsers` reads `userIds` of the connections route) with the secret in `x-collab-internal-secret`; any non-2xx, timeout or network error throws (the message never contains the secret). `createAdapters` uses it only when both `COLLAB_INTERNAL_URL` and `COLLAB_INTERNAL_SECRET` are set. | `CollabGateway` |
| `collab-gateway/fake.ts`, `collab-gateway/unreachable.ts` | `FakeCollabGateway` (tests: `setConnections`, `reachable`, the `copies` it was asked for) and `UnreachableCollabGateway` (always throws, so the api fails closed). `createAdapters` returns the unreachable one as `collab`, when `COLLAB_INTERNAL_URL` or `COLLAB_INTERNAL_SECRET` is missing. | `CollabGateway` |
| `notifier/` | Fake and Web Push delivery using VAPID. | `Notifier` |
| `presence/` | Per-space presence in Redis with the specified expiry; memory fake for local/test. | `PresenceStore` |
| `env.ts` | `Env` (map of name to value, usually `process.env`), `AppEnv`, `need`, `appEnv`, `isLocal`, `requireSecret`. | none |
| `base64url.ts` | `toBase64Url`, `fromBase64Url`: unpadded base64url. Used by `ids/` for tokens. | none |

## Environment rules

- `APP_ENV` is `dev`, `test` or `production`. Fail-closed: unset or empty means `production`; any other value throws.
- Each service kind has a selector variable. The selector has no default in production, so a missing one throws at startup:
  - `MAILER`: `console` or `resend`.
  - `MEDIA` has no selector: `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` all set gives the LiveKit adapter; all three empty gives the fake, which is allowed only when `APP_ENV` is `dev` or `test`; one or two set, or none in production, throws.
  - `HumanCheck` has no selector: `TURNSTILE_SECRET_KEY` gives the Turnstile adapter; empty gives the fake, which is allowed only when `APP_ENV` is `dev` or `test`.
  - `Notifier` has no selector: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` and `VAPID_SUBJECT` are all required in production; dev and test use the fake.
  - `PresenceStore` uses `REDIS_URL` in production; dev and test use memory if Redis is not configured.
  - `IDENTITY`: `google` or `fake`.
  - `OBJECT_STORE`: `disk` or `r2`.
  - `RATE_LIMITER`, `EVENT_BUS`, `JOB_QUEUE`: `memory` or `redis` / `bullmq`. These default to `memory` only when `APP_ENV` is `dev` or `test`.
- `USER_TOPIC` is `memory` or `redis`. When unset, it uses Redis if `REDIS_URL` is set; otherwise it uses memory only in `dev` or `test`.
- Local-only choices (`console` mailer, `fake` identity, `disk` store, `memory` limiter, bus, user topic and queue) throw unless `APP_ENV` is `dev` or `test`. The reason is stated in each error message: the console mailer prints login links, the fake identity accepts any email, and the disk store keeps files on local disk.
- `requireSecret` needs at least 16 characters, and at least 32 when `APP_ENV` is `production`.
- Unknown selector values throw with the list of accepted values.

## Shared Redis

- `createAdapters` builds one `SharedRedis` when `REDIS_URL` is set. The rate limiter, event bus, user topic, presence store and job queue use that one client.
- Each factory also works without the shared client. In that case it builds its own client from `REDIS_URL` and closes it in its own `close()`.
- `Adapters.close()` closes the event bus, user topic and job queue first (stop subscriptions and workers), then the shared client. It is safe to call more than once.

## Access tokens

- The `AccessToken` signer is an EdDSA JWT built from `ACCESS_TOKEN_KEYS` and `ACCESS_TOKEN_CURRENT_KID` (see `token-signer/`).
- Connection tokens need no key. They are random strings, and the database stores only their hash.

## Failure modes

- A missing or invalid variable throws during `createAdapters`, before the app serves requests.
- Redis connects lazily (`lazyConnect`), so an unreachable Redis appears on the first command, not at startup.

## Testing

`bun test packages/adapters`. Boot rules are tested in `test/adapters.test.ts` (`createMailer`, `createMedia`, `createIdentityProvider`, `createObjectStore`, `createRateLimiter`, `createEventBus`, `createJobQueue`, `appEnv`, `requireSecret`) and `test/notifier-create-adapters.test.ts` (`createNotifier`). The Redis factory test is `test/redis-create-adapters.test.ts` and needs `TEST_REDIS_URL`.
