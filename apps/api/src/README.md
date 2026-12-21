# apps/api

Purpose: the REST API (NestJS on Bun). It checks each request against the contract in `@xom/protocol`, calls a use case in `@xom/services`, and returns a body that matches the contract. It holds no business rules: positions, permissions, Xu and rewards are decided on the server by `packages/core` and `packages/services`. Spec: `spec/05-api.md`, `spec/03-architecture.md` §2 and §4.

## Files

| File | Responsibility |
| --- | --- |
| `main.ts` | Process entry point: builds config and deps from the environment, listens on `API_PORT`, and closes adapters and DB on SIGINT/SIGTERM. Outside production it warns when `EVENT_BUS` is `memory` (or unset): `member.left` then never reaches the world, which runs in another process. |
| `app.ts` | `createApp` and `appModule`: Nest versioning, CORS for one origin, the global guards, interceptors and filters, and the list `API_CONTROLLERS`. `buildFromEnv` wires the real adapters. |

## Feature folders

| Folder | Routes (all under `/v1` unless noted) |
| --- | --- |
| `auth/` | `auth/email/start`, `auth/email/verify`, `auth/google/start`, `auth/google/callback`, `auth/refresh`, `auth/logout`; `GET /.well-known/jwks.json` (no prefix). |
| `calendar/` | Space meetups, RSVP responses and worker reminder events. |
| `health/` | `GET /v1/health`. |
| `media/` | `POST /spaces/:spaceId/media-tokens` (see `media/README.md`). |
| `collab/` | `GET /spaces/:spaceId/collab-docs`, `GET` and `PUT /spaces/:spaceId/whiteboard-library` (see `collab/README.md`). |
| `economy/` | `GET /spaces/:spaceId/fund`, `GET /spaces/:spaceId/ledger`, `POST /spaces/:spaceId/fund/contributions` (see `economy/README.md`). |
| `files/` | The document cabinet: upload, complete, list, quota, file, download, delete, restore (see `files/README.md`). |
| `me/` | `GET/PATCH /me`, `POST /me/photo-uploads`, `GET/PATCH /me/settings`, `GET /me/items`, `GET /me/spaces`, `POST /connection-tokens`. |
| `notifications/` | Lists the signed-in user’s notifications, counts unread items, and marks them read. |
| `photos/` | `GET /photos/*key` redirects public profile photo keys to a signed object-store read URL. |
| `me/` | `GET/PATCH /me`, `POST /me/photo-uploads`, `GET/PATCH /me/settings`, `POST/DELETE /push-subscriptions`, `GET /me/spaces`, `POST /connection-tokens`. |
| `spaces/` | Spaces, members, member settings, invites (see `spaces/README.md`). |
| `social/` | Comments on posts, meetups and files. |
| `users/` | Public profiles, followers and following, `POST/DELETE /follows`; and the dev-only `dev/objects` store. |

Each feature folder has a `*.module.ts` that lists its controller; `app.ts` imports them.

## Request pipeline

Global order, from `app.ts`: request id middleware, then the JSON-only body check, then `AuthGuard`, then `RateLimitGuard`; interceptors run `IdempotencyInterceptor` then `ResponseContractInterceptor`; `ErrorFilter` turns every error into `{ error: { code, message, details?, requestId?, retryAfterMs? } }`.

- Handlers do not validate by hand. They call `contract("<operationId>")` and pass `params`, `query` or `body` through it, so a wrong route or a skipped check fails a test (see `test/contract-guard.test.ts`).
- Every Nest route must be a contract endpoint with the same method and URL, including the version (`test/routes.test.ts`).

## Rules

- `DevObjectsController` is registered only when `APP_ENV !== "production"` (spec/06 §6). In production its routes do not exist.
- Cookie endpoints (`refresh`, `logout`) need the exact `WEB_ORIGIN` in `Origin`, else 403; they also need the `xom_rt` cookie, else 401. Bearer endpoints never read the cookie.
- The config (`config/`) and the ports module (`config/ports.module.ts`) decide every dependency; controllers inject tokens, never concrete SDKs.
- `trust proxy` is set to 1 because Railway terminates TLS in front of the API.

## Testing

See `test/README.md`. The HTTP test starts the real app with `listen(0)`, so no fixed port is used.
