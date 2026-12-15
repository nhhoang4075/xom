# API tests

Purpose: check the API's routes against the contract, the contract guard on handlers, the response check, and the HTTP behaviour end to end.

## Files

| File | What it checks | Database |
| --- | --- | --- |
| `routes.test.ts` | Every Nest route is a contract endpoint with the same method and versioned URL; no route is registered twice. | none |
| `contract-guard.test.ts` | Every handler that has `params`, `query` or `body` in the contract calls `contract("<its operationId>")` for each of them. The check itself must catch a skipped or wrong call. | none |
| `photos.test.ts` | Public photo contract, user and space WebP/JPEG key validation, signed redirect headers and expiry, and signature verification through `DiskObjectStore`. | none |
| `api.test.ts` | Real Nest app over HTTP: login and me flow, refresh cookie attributes, EdDSA token against the JWKS, Bearer versus cookie, Origin checks, JSON body, CORS, the Google flow, profiles, settings (time zone alias stored as the canonical name, lowercase name 400), photo upload and dev object store, signed GET for space files in `dev/objects` (403 unsigned, tampered or expired), production 404 for `dev/objects`, REST conventions (request id, idempotency, rate limits, private 404), and `POST /spaces/:spaceId/media-tokens` (201 for a space room, 403 outside a zone, 400 for a room of another space, refusal for a stranger, 401 without a token, 429 after 30 requests in a minute), `PATCH /spaces/:spaceId/zones/:zoneId`, `PUT /me/look` (200, 400 for an unknown item, 401), the whiteboard page endpoints (201, 200, 204, 409 while in use, 403 for a guest), `loadConfig` fail-closed rules, and rate-limit keys without a raw email or token. | yes; buying a wearable with personal Xu (`POST /me/purchases`: Idempotency-Key, replay, already owned, then the look accepts every colour). |
| `shared/` | `response-contract.interceptor.test.ts`, see `shared/README.md`. | none |

## Setup

- `api.test.ts` uses `${TEST_DB_NAME ?? "xom_api_test"}_http`, created and migrated by the test. The admin connection is `TEST_DATABASE_ADMIN_URL` (default `postgres://localhost:5432/postgres`).
- The server uses `app.listen(0)`, and the production check uses another `listen(0)`. No fixed port is used.
