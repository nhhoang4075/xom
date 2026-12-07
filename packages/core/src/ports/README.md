# Ports

Purpose: the interfaces that the pure core needs from the outside world (time, ids, identity, mail, media, file storage, job queue, rate limiting, token signing, event bus). `packages/core` declares them and never implements them; adapters live in `packages/adapters`, services receive them as parameters.

## Files

| File | Port | What the non-obvious parts mean |
| --- | --- | --- |
| `clock.ts` | `Clock` | `now()` returns a `Date`. Services read time through this port instead of calling `Date.now()` directly, so tests can move time. |
| `id.ts` | `IdGenerator` | `uuid()` returns a UUIDv7 string (entity ids, see the glossary). `token(bytes)` returns `bytes` random bytes as unpadded base64url. Used for refresh tokens, magic links and connection tokens. |
| `identity.ts` | `IdentityProvider`, `IdentityProfile` | External identity provider (Google OAuth 2.0, authorization-code flow). `subject` is the provider's stable id (Google `sub`). `state` in `authUrl` is opaque and comes back unchanged on the callback. `exchange` throws on a bad `code`. Called by `api` when the user signs in with Google. |
| `event-bus.ts` | `EventBus`, `EventBusSubscription`, `EventBusHandler`, `EventBusHandle` | In-app event bus (spec/03 §4: Redis Streams `bus:activity`; in-memory fake). Delivery is at-least-once, so handlers must be idempotent and use `event.busEventId` (or a key derived from it) as the `idempotencyKey` when writing to the ledger (spec/04 §13). `publish` validates against the BusEvent schema and throws without publishing when it is wrong. A handler that returns normally acks the event; a throw means it will be redelivered. Each group receives every event; consumers inside one group share them. Events of types outside `types` are acked and skipped so the group does not stall. A failed event is redelivered after a wait that the adapter chooses (the adapter's description says how). Each event is delivered at most 5 times per group; if the 5th attempt still fails, the adapter moves it to a dead-letter list (Redis: stream `<stream>:dead`; memory: `deadLetters()`) and treats it as acked. |
| `job-queue.ts` | `JobQueue`, `JobOptions`, `JobHandler` | Delayed jobs for the worker's internal work (spec/03 §4, BullMQ; in-memory fake runs jobs at once). Not the product event flow, which goes through `EventBus` (spec/_decisions.md: "BullMQ only for internal jobs"). Examples: a reminder 10 minutes before an event, cleanup of soft-deleted files. `jobId` deduplicates: while a job with the same id is still waiting, enqueuing it again is ignored. `data` must be plain JSON. A handler that throws fails the job, and the adapter retries it. |
| `media.ts` | `MediaProvider`, `MediaTokenOptions`, `SignedMediaToken` | Signs the LiveKit token for one user in one media room (spec/04 §8 "Media"). Real adapter: LiveKit Cloud. Fake: a deterministic string, no network. `ttlSeconds` is the lifetime (callers pass 3600); `canPublish` is written into the token. Returns the LiveKit `url` with the `token`. |
| `mailer.ts` | `Mailer`, `MagicLinkMail` | Transactional email over an HTTPS API, not SMTP, because Railway blocks SMTP. Real adapter: Resend. Fake: prints the link to the console. The link points at the web app, which then calls `POST /auth/email/verify`. |
| `object-store.ts` | `ObjectStore`, `ObjectMeta` | Binary files (avatars, attachments) on Cloudflare R2 or local disk (spec/06 §6). The service signs a presigned PUT for the client, then checks the upload with `head()`. `ttlSeconds` is how long the URL works (300 s for avatars). `head()` returns `null` for a missing object. `delete()` does not throw when the object is missing. |
| `rate-limiter.ts` | `RateLimiter`, `RateLimitRequest`, `RateLimitResult` | Follows draft-ietf-httpapi-ratelimit-headers -11 (RFC 9651 Structured Fields) and spec/05 §6. `key` is the subject (for example `user:123` or `ip:1.2.3.4`); `policyName` is the name shown in the Structured Fields header. The result carries ready-made `policyHeader` and `limitHeader` strings. Memory adapter for local and test, Redis for staging and production. |
| `token-signer.ts` | `TokenSigner`, `PublicJwk`, `TokenCheck` | Stateless JWT signed with EdDSA (Ed25519). Headers carry `kid`; claims carry `iss`, `aud`, `iat`, `exp` (spec/05 §2). Used for AccessToken (`aud: "xom"`) and other short-lived server tokens. Each token kind has its own `aud`, so one kind cannot be accepted as another. Not for one-time secrets: those are random strings whose hash the database stores. `verify` returns `expired` so that the client knows to refresh. `publicKeys()` includes the current key and older keys that can still verify, for the JWKS document (spec/05 §2). |

## Notes

- Ports contain types only. There is no runtime code in this folder, so nothing here can be tested by itself; the adapters are the code under test.
- The clock returns a `Date`, while the rules in `rules/` take epoch milliseconds. Callers convert at the boundary.

## Testing

There are no tests in `test/` for this folder.
