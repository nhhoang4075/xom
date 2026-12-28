# Shared use-case helpers

Purpose: the pieces every use case uses: the error type, the configuration and dependency bag, signed pagination cursors, idempotency keys, hashing and a date helper.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `errors.ts` | `AppError`, `unauthenticated`, `forbidden`, `notFound`, `gone`, `conflict`, `pgErrorCode`, `isUniqueViolation` | Business errors and Postgres error helpers. |
| `deps.ts` | `ServiceConfig`, `DEFAULT_CONFIG`, `Deps`, `WorldDeps` | Runtime settings and the dependency bag of the use cases. |
| `cursor.ts` | `encodeCursor`, `decodeCursor`, `CursorKind` | Signed keyset cursors for lists (kinds: `members`, `feed`, `followers`, `following`, `spaces`, `collab_docs`, `ledger`, `fund_ledger`, `space_purchases`, `focus_sessions`, `space_bans`, `reports`). |
| `idempotency.ts` | `reserveIdempotency`, `completeIdempotency`, `IdempotencyParams`, `StoredResponse` | Idempotency keys of HTTP writes. |
| `hash.ts` | `sha256Hex`, `hmacSha256Base64Url`, `canonicalJson` | Hashing helpers. |
| `stable-bus-event-id.ts` | `stableBusEventId` | UUIDv7 for an event that may be published again: the time part of a source UUIDv7 and a hash of the name. |
| `time.ts` | `addSeconds` | Returns a new date `d` plus `s` seconds. |

## Errors

- `AppError` is the error a use case throws. The HTTP layer maps `code` to a status code; the world maps it to a reason for closing the connection. `details` is extra data sent to the client.
- Helpers: `unauthenticated` (401), `forbidden` (403), `notFound` (404, also used to hide that a resource exists), `gone` (410: it existed but expired, was revoked or was used), `conflict` (409).
- `isUniqueViolation` is true for SQLSTATE `23505`. Use it to turn the error into a friendlier one or to retry.

## Dependencies and configuration

- `Deps` holds everything a use case may touch: the database, the clock, id generation, the mailer, the identity provider, token signing, file storage, the rate limiter and the configuration. It is passed as the first parameter; nothing is imported globally.
- `WorldDeps` is the minimum the world needs to consume a ConnectionToken: only `db` and `clock`, without Nest.
- `ServiceConfig` is filled by the app from environment values. `webOrigin`, `worldUrl`, `refreshTokenSecret` and `cursorSecret` have no default and must be given.
- `DEFAULT_CONFIG` values: session 30 days; refresh-token grace 30 seconds; AccessToken 15 minutes; magic link 15 minutes, at most 5 links per hour per address and at least 60 seconds apart; ConnectionToken 30 seconds; at most 5 spaces owned per person.
- `refreshTokenSecret` (`REFRESH_TOKEN_SECRET`) derives the next RefreshToken (`spec/05` §2). `cursorSecret` (`CURSOR_SECRET`) signs cursors with HMAC-SHA256 (`spec/05` §4, `_decisions.md` A9). Keep it apart from the AccessToken key.

## Cursors

- Format: `base64url(JSON [sortKey, id]) "." HMAC-SHA256(secret, kind "." payload)`. `sortKey` is the sort value of the last row on the page, `id` is its id.
- The kind of list is inside the signed part, so a cursor of one list is refused by another.
- The signature is compared in constant time. A cursor that was altered, forged, malformed or belongs to another list throws `validation_failed`.
- Cursors do not expire.

## Idempotency

- `reserveIdempotency` runs before the handler. It inserts the `(user_id, key)` row as a reservation. If the request already completed, it returns the `StoredResponse` to replay. If the reservation succeeded, it returns `null`: this is the first request and the handler runs.
- The same key with another endpoint or another body throws `idempotency_conflict`.
- A parallel request waits on the primary key until the first one commits, then reads and replays its stored result. The read locks the committed row.
- `completeIdempotency` writes the status code, the response and `completed_at` in the same transaction as the handler's work.

## Hashing

- `sha256Hex` is used for random 256-bit tokens only, so a fast hash without salt is enough. The database stores only the hash.
- `hmacSha256Base64Url` returns the base64url form without padding (43 characters, the same shape as a random 256-bit token).
- `canonicalJson` sorts object keys so the same value always hashes to the same bytes.

## Testing

- `test/shared/cursor.test.ts`: the signed cursor helper, pure HMAC, no database.
- `test/idempotency.test.ts`: reservation, replay and conflict against Postgres.
