# src/rest

Purpose: the REST contract for `apps/api`. Each endpoint is declared once with `defineEndpoint` (method, path, schemas, auth, permission, rate limit); the declaration drives `contracts/openapi.yaml`, request and response checks and the typed `EndpointMap`. The spec is spec/05-api.md.

## Files

| File | Responsibility |
|---|---|
| `index.ts` | constants (`API_BASE`, `IDEMPOTENCY_HEADER`, `REFRESH_COOKIE`, `ACCESS_TOKEN_TTL_SECONDS`) and public exports |
| `define.ts` | `defineEndpoint`, the `Endpoint` type, rate limit types, `apiPath`, `endpointPath`, `validateEndpoints` |
| `endpoint-map.ts` | Ordered `endpoints` for OpenAPI, `EndpointMap`, `OperationId`, `endpointById` (types from `operationId` to the declaration) |
| `users.ts` | auth, me, profile, look, settings, follows, photo reads, JWKS, connection tokens |
| `spaces.ts` | spaces, zones, members, invites, bans, items, purchases, votes, wallets, fund, quests, stats (still has its comments: an open teammate PR touches it) |
| `activity.ts` | files, chat, collab docs, meetups, focus, streak, tree, guestbook, media tokens, recordings, thanks |
| `social.ts` | posts, recap drafts, comments, reactions, notifications, `WebPushPayload`, push subscriptions, search, reports |

## Constants (`index.ts`)

- The REST base is `/v1`. An endpoint with `version: 2` lives under `/v2`; use `endpointPath()` to build the real URL.
- `IDEMPOTENCY_HEADER` is `Idempotency-Key`; required when `idempotent: true`.
- `REFRESH_COOKIE` is `xom_rt`, an HttpOnly cookie with Secure, SameSite=Lax, Path=/v1/auth. Only `/auth/refresh` and `/auth/logout` read it. Other endpoints use `Authorization: Bearer <AccessToken>`.
- `ACCESS_TOKEN_TTL_SECONDS` is 15 minutes.

## How an endpoint is declared (`define.ts`)

- `auth`: `public`, `optional` (personalised when a token is present), `user` (Bearer AccessToken), `refresh` (refresh cookie) or `signature` (LiveKit webhook signature).
- `version` is raised only for a breaking change. The new declaration uses the same `path`, `version: 2` and a new `operationId`; the old one is marked `deprecated` with `replacedBy`.
- `absolute: true` keeps the path without a version prefix (for example `/.well-known/jwks.json`). It cannot be combined with `version`.
- `defineEndpoint` has no registration side effects. The assembled list is checked by `validateEndpoints` for duplicate operation IDs and method/URL pairs. `defineEndpoint` throws on an invalid version, `absolute` with `version`, or `deprecated` without `replacedBy`. Whether `replacedBy` exists is checked by the tests, because the replacement may be declared later.
- `response: null` means 204 No Content. `status` defaults to 200 (201 for creates when declared).
- `rateLimit` can list several structured rules; a request that exceeds a rule gets 429 unless it sets `onLimit: "continue"`. Scopes: user, IP, target email, token in a link, or a user inside a space. An IP rule can set `distinctBy: "email"` to count normalized email digests once per window. OpenAPI exposes these rules as `x-xom-rate-limit`.
- `contentType` overrides JSON (for example `text/calendar`).

## Rules in the DTOs

- Errors use `ErrorBody` from `primitives.ts`. Some endpoints return a conflict with extra data (for example a recap conflict returns the existing `postId`; a settings revision mismatch returns the current value in `details`).
- Optimistic writes carry a `revision`; a mismatch is 409.
- `users.ts`: the email start endpoint answers 202 even when the address has no account; `redirectPath` is filtered against open redirects; a refresh token rotates on every use, and reusing an old one within 30 seconds returns the next token, after 30 seconds the whole chain is revoked; connection tokens are one-time and last 30 seconds (proposed in the comments); JWKS publishes EdDSA (Ed25519) keys.
- `activity.ts`: uploads are checked by extension and magic bytes against `FILE_CONTENT_TYPES` with a 25 MB cap (`MAX_FILE_BYTES`); `CreateFileRequest` takes any `contentType` string and any positive `sizeBytes` so the service, not the schema, answers 413 `file_too_large` and 415 `file_type_not_allowed` as `spec/05` says; `folder` is the cabinet folder name (trimmed, 1 to 60 characters, no `/`), null when the file is outside any folder; `listSpaceFiles` takes `q` (name contains it, letter case ignored) and `deleted=true` (the trash, owner/admin); `restoreFile` brings a file back within 30 days; download URLs are signed for 5 minutes (proposed); media tokens last 10 minutes.
- `activity.ts` recordings (F-MED-11): `Recording` (`RecordingDto`) is a started recording with `status` (`processing`, `ready` or `failed`), `zoneName`, `startedBy`, `startedAt`, `endedAt`, `durationMs`, `sizeBytes` (only when ready) and `expiresAt` (`endedAt` + 30 days). `listSpaceRecordings` is for members only (guests 403); `getRecordingDownload` and `getRecordingPlayback` (inline, for the in-app player) reuse `DownloadUrl`; `deleteRecording` is owner/admin and only sets `deleted_at`.
- `activity.ts` whiteboard Library: `LibraryItem.elements` stay plain JSON objects (Excalidraw internals are not modelled); `UpdateWhiteboardLibraryRequest` allows at most 200 items (`WHITEBOARD_LIBRARY_MAX_ITEMS`) and the body at most 1 MiB (`WHITEBOARD_LIBRARY_MAX_BODY_BYTES`, enforced by api); `baseVersion` must equal the stored version or the answer is 409.
- `social.ts`: audience pairs are validated (wrong pairs are 422). A recap source can have at most one recap post. `RecapDraft.photoKeys` stays empty until the server keeps whiteboard pictures (F-COL-04); the client draws `boardPageIds` itself.
- `spaces.ts`, join policy and time zone (02 §2.3, §6.5): `JoinPolicy` is `open` or `approval` and applies only to public and unlisted xóm. `SpaceTimezone` accepts exactly a name of `TIMEZONES` (`src/timezones.ts`, see `scripts/README.md`), so lowercase spellings and aliases such as `Asia/Saigon` are rejected. `Space.joinPolicy` and `Space.timezone` are optional for now, because the contract is merged before its producer (#128); a missing value is never inferred. In `UpdateSpaceRequest` the time zone is owner only, at most once a day, effective from the next 00:00 in the old time zone; the limit and the effective time are checked by the use case.
- `spaces.ts` requests to join (02 §2.3, #124): `JoinRequest` has `user`, `state`, `createdAt`, `resolvedAt` and `resolvedBy`; `ResolveJoinRequestRequest` takes only `decision` (`approved` or `rejected`). The limit of 5 new requests per minute and the 24-hour wait after a rejection are counted by the service, not by an endpoint `rateLimit`.
- `spaces.ts` (current comments): purchases above 500 Xu (proposed threshold) go to a vote (202); the fund contribution cap is 100 000 Xu per call; the default invite lasts 168 hours.

## Testing

`test/rest.test.ts` checks path naming, unique method plus URL and `operationId`, that `deprecated` points to a real replacement, `endpointPath` rules, parameter schemas, the idempotency requirement on purchases, partial PATCH bodies and device settings defaults.

- `activity.ts` whiteboard pages (F-COL-07): `BoardPage` (`id`, `name` 1 to 60 trimmed, `createdBy`, `createdAt`, `updatedAt`, `shownOn`, `inUse`); `shownOn` is the Board showing it. `listBoardPages` returns `{ items }` with no paging (at most 30). `openBoard` returns `{ page }`, `null` for a guest or at 30 pages. `CollabDoc.boardPageId` is additive and `CollabDoc.name` is `""` while the Board has no page.
