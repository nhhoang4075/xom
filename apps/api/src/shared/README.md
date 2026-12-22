# API shared infrastructure

Purpose: cross-cutting pieces used by every controller: the contract bridge, auth, rate limits, idempotency, errors, cookies, request ids and response checks.

## Files

| File | Responsibility |
| --- | --- |
| `contract.ts` | `contract(operationId)`: the typed validators for `params`, `query` and `body` of one endpoint, plus `parse` (throws `validation_failed` with `issues`). |
| `route-endpoint.ts` | Reads Nest's route metadata into the `METHOD /url` key and finds the matching contract endpoint. Used by the guards and interceptors. |
| `auth.guard.ts` | `AuthGuard`: checks the auth level of each endpoint (`public`, `optional`, `user`, `refresh`, `signature`); sets the user id for `AuthUserId`. |
| `rate-limit.guard.ts` | `RateLimitGuard`: the per-endpoint and default limits (`createSpace` is counted by the interceptor). |
| `rate-limit.ts` | `applyRateLimit`, `getClientIp`, `subjectFor`, `digestSubject`. The limiter call fails closed: no answer within `RATE_LIMITER_TIMEOUT_MS` (2000) becomes a 503 `unavailable`. |
| `idempotency.interceptor.ts` | `IdempotencyInterceptor`: runs idempotent endpoints in one transaction with a stored response. |
| `response-contract.interceptor.ts` | Checks every JSON response against the endpoint's response schema and returns the parsed value. |
| `errors.ts` | `ErrorFilter` and `statusOf`: maps `AppError` codes to HTTP status and builds the error body; a body-parser "entity.too.large" error (JSON body over its limit) becomes 413 `payload_too_large` instead of 500. |
| `request-id.middleware.ts` | Sets `x-request-id` (keeps a valid one from the client, else a new UUIDv7). |
| `json-body.ts` | `requireJsonBody()`: a body must be `application/json`, except for `/dev/objects/*` and the LiveKit webhook, which also accepts `application/webhook+json` and preserves the raw body for signature verification. `isWhiteboardLibraryUpload(req)` picks the one route (`PUT /v1/spaces/:spaceId/whiteboard-library`) whose JSON body may be 1 MiB; every other route keeps the 100 KB default. `deferCreateSpaceBodyError()` carries a body error of `POST /spaces` to the interceptor, so it counts against the limit (`spec/05-api.md` §6). |
| `cookies.ts` | Reads cookies and sets or clears the refresh cookie `xom_rt`. |
| `transaction-aware-db.ts` | Wraps the DB so queries use the active idempotency transaction. |

## Non-obvious rules

- `AuthGuard` never reads the cookie for Bearer endpoints. A route that is not in the contract, or uses an unsupported level (`signature`), throws an `Error`. The guard fails closed.
- Refresh cookie `xom_rt`: `HttpOnly; Secure; SameSite=Lax; Path=/v1/auth` in every environment, including dev and test (`spec/_decisions.md`).
- Error codes map to HTTP codes in `STATUS` (`errors.ts`). An unknown code becomes 400. `rate_limited` also sets `Retry-After` in whole seconds (at least 1).
- `ErrorFilter` never leaks detail for unexpected errors: they are logged with the request id and answered as `internal` (500).
- Response checks: a response that breaks its schema throws an `Error` that does not include the data, so it becomes a 500. Endpoints without a response schema (204, 302) and non-JSON content types pass through.
- Rate limit subjects for `email` and `token` scopes are hashed (SHA-256, first 32 hex characters), so raw emails and feed tokens do not reach Redis limiter keys or rate-limit logs. An IP rule with `distinctBy: "email"` stores each normalized email digest once per window. The `email` rule on `startEmailLogin` sets `onLimit: "continue"`; the service then answers 202 without sending a mail when its per-email cap is reached. The rule is documented on `digestSubject`.
- Idempotency keys must be 8 to 64 characters. A missing or invalid key is `idempotency_key_missing` (400). A failed handler or response write rolls back the whole operation, including the reserved key.
- Request ids: 1 to 64 characters of letters, digits, `-` and `_`.

## Testing

`test/shared/response-contract.interceptor.test.ts` covers the response check. `test/api.test.ts` covers the rest over HTTP (see `test/README.md`).
