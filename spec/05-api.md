# 05 · REST API

> The source of truth is code: `packages/protocol/src/rest/*` (zod DTOs + the endpoint list). Machine-readable version: `contracts/openapi.yaml` (OpenAPI 3.1), generated with `bun run contracts`.
> apps/api (NestJS on Bun) validates with these very schemas through the function `contract(operationId)` (`apps/api/src/contract.ts`). Neither nestjs-zod nor `@nestjs/swagger` is used: `openapi.yaml` is generated from `packages/protocol`, not from controllers.
> Detailed permissions by role are in `02-domain.md`; the "Minimum permission" column below is a sensible minimum, marked "(per 02-domain)" when it depends on rules there. Numbers marked "(proposed)" are defaults.

## 1. General conventions

| Item | Convention |
|---|---|
| Base | `https://api.xom.app/v1` (local `http://localhost:3001/v1`). Exception: `/.well-known/jwks.json` |
| Format | JSON UTF-8, `camelCase` keys like TS. Never return `undefined` fields; a field without a value is `null` |
| Path | Plural nouns, `kebab-case`, at most 2 ID parameters in a path (`/spaces/:spaceId/zones/:zoneId`). Resources with a global ID are addressed directly (`/files/:fileId`, `/meetups/:meetupId`) |
| ID | UUIDv7 as a string; `itemKey`, `templateKey` are static `snake_case` keys; `areaKey`, `mapKey` follow Tiled (`kebab-case`) |
| Time | ISO 8601 UTC (`2026-10-17T08:30:00.000Z`). A "day" (caps, streaks, statistics) is computed in the time zone of the user or of the xóm (02 §6.5), as `YYYY-MM-DD` |
| Method | `GET` reads; `POST` creates or acts; `PATCH` partially edits; `PUT` replaces entirely or sets an idempotent state (`/reactions`, `/meetups/:id/rsvp`, `/votes/:id/ballot`); `DELETE` deletes |
| Success codes | 200 (with body), 201 (created), 202 (accepted, processed later or needs a vote), 204 (no body), 302 (OAuth) |
| Input validation | `contract(operationId).params/query/body(...)` with the exact schema of the endpoint in `packages/protocol`; wrong input gives 400 `validation_failed` with `issues`. Unknown fields are ignored. The response also goes through `contract(...).response(...)` before being returned |
| CORS | Only `https://xom.app` and the staging environment; `credentials: true` for the RefreshToken cookie |

## 2. Authentication

| Part | Convention |
|---|---|
| Sign-in | Email magic link (`POST /auth/email/start` → link in the email → `POST /auth/email/verify`) or Google OAuth (`/auth/google/start` → `/auth/google/callback`). No passwords (port `IdentityProvider`) |
| Anti-bot | `humanCheckToken` (Turnstile) required at `email/start` |
| AccessToken | JWT signed with **EdDSA (Ed25519)**, lives **15 minutes** (`ACCESS_TOKEN_TTL_SECONDS`). Header `Authorization: Bearer <token>`. Claims: `sub` (userId), `iat`, `exp`, `iss: "https://api.xom.app"`, `aud: "xom"`, `kid` in the header. Contains no role in a space (roles are read from DB/cache on each request). Every token check refuses a guest when `now >= guest_expires_at` |
| RefreshToken | Random string, stored hashed in `refresh_tokens`, sent in the cookie `xom_rt` (`httpOnly; Secure; SameSite=Lax; Path=/v1/auth`), lives 30 days (proposed). **Rotated** on every `POST /auth/refresh`; reusing a rotated token **within 30 seconds** (grace, configurable) → returns the exact next token already issued (next token = HMAC-SHA256 of the old token with a private server key, so it can be recomputed while the DB still stores only hashes); after 30 seconds → the whole chain is revoked (see `_decisions.md`). Refresh refuses guests at or after `guest_expires_at` |
| JWKS | `GET /.well-known/jwks.json` returns the public key (`kty: OKP, crv: Ed25519, alg: EdDSA`). Services in other languages (Go/Python), apps/world and apps/collab verify the AccessToken themselves with JWKS, cached 1 hour, key rotation by `kid` |
| WebSocket | `POST /connection-tokens {spaceId}` → a single-use `connectionToken`, 30 seconds (see `04-realtime.md` §2). World refuses an expired guest when consuming the token and closes the connection at `guest_expires_at` |
| Collab | Hocuspocus receives the AccessToken in the provider's `token`; verified with JWKS, then the member's role in the space is read once on connection (a guest is view only); `member.left` closes that person's connections, and a guest connection closes at `guest_expires_at` |
| Anti-CSRF | Endpoints receiving the `xom_rt` cookie (`/auth/refresh`, `/auth/logout`) require the `Origin` header to be in the allowed list (the web of the right environment), otherwise 403 `forbidden`. Needed even with `SameSite=Lax` because `staging.xom.app` and `xom.app` are the same site. Bearer endpoints need no check because the browser never sends Bearer by itself |
| Authentication levels in the tables | **public**: none needed; **optional**: personalised if there is a token; **Bearer**: AccessToken required; **cookie**: RefreshToken cookie required; **signature**: LiveKit webhook |

## 3. Errors

Every error returns `ErrorBody`:

```json
{ "error": { "code": "insufficient_funds", "message": "Quỹ xóm không đủ 600 Xu.", "details": { "balance": 420 }, "requestId": "01J…", "retryAfterMs": 0 } }
```

`code` belongs to `ERROR_CODES` (`packages/protocol/src/enums.ts`), shared with realtime. `message` is a Vietnamese sentence that can be shown right away; the client should translate by `code`. Unknown errors: 500 `internal`, no details leaked (full log on the server + Sentry, with `requestId`).

| HTTP | `code` |
|---|---|
| 400 | `bad_request`, `validation_failed` (`details.issues` per field), `idempotency_key_missing`, `human_check_failed` |
| 401 | `unauthenticated`, `token_expired` (the client calls `/auth/refresh` then retries once) |
| 403 | `forbidden`, `level_required` (except when buying an item from the fund) |
| 404 | `not_found` (also used when there is no permission to see a private resource, so its existence is not revealed) |
| 409 | `conflict` (including a `revision` mismatch when PATCHing settings), `idempotency_conflict`, `handle_taken`, `insufficient_funds`, `slot_limit_reached`, `quota_exceeded`, `cap_reached`, `vote_required`, `level_required` (when buying an item from the fund) |
| 410 | `gone` (expired invite, rotated link) |
| 413 / 415 | `file_too_large` / `file_type_not_allowed`, `payload_too_large` |
| 429 | `rate_limited` + header `Retry-After` (seconds) and `retryAfterMs` |
| 500 / 503 | `internal` / `unavailable` |

## 4. Cursor pagination

| Item | Convention |
|---|---|
| Query | `?cursor=<opaque string>&limit=20` (`limit` 1–100, default 20) |
| Response | `{ "items": [...], "nextCursor": "…" \| null }`; `null` means the end |
| Cursor | Base64url of the page's last `(sortKey, id)`, HMAC-signed by the server so the client cannot modify it (proposed). No `offset`/page numbers |
| Order | Newest first by default (`createdAt desc, id desc`); comments and zone/space chat messages are displayed oldest first, but the API still returns newest first for scrolling back. Exception: the xóm member list returns **oldest first** (`joinedAt asc, userId asc`): it is a name board, the founder and early joiners come first |
| Small, fixed lists | Return `{ "items": [...] }` without a cursor (templates, zones, items, quests…) |

## 5. Idempotency-Key

| Item | Convention |
|---|---|
| Required for | Every endpoint that spends Xu or creates something hard to undo: `POST /spaces`, `/spaces/:spaceId/purchases`, `/me/purchases`, `/space-items/:spaceItemId/upgrades`, `/spaces/:spaceId/fund/contributions`, `/quests/:questId/contributions`, `/spaces/:spaceId/meetups` (the "Notes" column has **Idempotency-Key**) |
| Value | A UUID generated by the client **once per intent** (kept the same on retry), 8–64 characters |
| Storage | Two layers. **Every** endpoint with an `Idempotency-Key` goes through table `idempotency_keys` (06 §2) UNIQUE `(user_id, key)`, which keeps the response for 24 hours; the row is INSERTed **before** the operation runs and the result is written in the same transaction, so two parallel requests with the same key do not run the operation twice: the later request waits for the lock and then replays the stored response. **Xu operations** additionally write `ledger_entries.idempotency_key` (UNIQUE, permanent) in that same transaction, as `{operationId}:{userId}:{key}`; this is the guard that still stops a second charge after the table row has expired. Rewards written by the worker have no HTTP request and use only the ledger key derived from the BusEvent (06 §3) |
| Same key, different endpoint | 409 `idempotency_conflict` (the key is tied to the `operationId`) |
| Resending the same key, same body | Returns the exact old response (same HTTP code) |
| Same key, different body | 409 `idempotency_conflict` |
| Missing key | 400 `idempotency_key_missing` |

## 6. Rate limit

| Group | Limit (proposed) |
|---|---|
| Default, signed in | 120 requests/minute/user |
| Default, not signed in | 60 requests/minute/IP |
| Auth | Per endpoint (table §8), stricter |
| Writing content | Per the "Notes" column (post, comment, file, report…) |

Each endpoint's own rules are in the contract as structured data `rateLimit: [{ limit, window, scope, distinctBy?, onLimit? }]` (`window` is `minute`/`hour`/`day`; `scope` is `user`/`ip`/`email`/`token`/`user_in_space`; `distinctBy` is `email` with `scope: ip`; `onLimit` is `continue` for an email rule); with several rules all are evaluated. An over-limit rule returns 429 + `Retry-After` (seconds), unless `onLimit: continue` is set. A rule that counts by email (`distinctBy` or `onLimit`) is left out of `RateLimit-Policy` and `RateLimit`, because its remaining count tells a caller whether that email was used recently; when no rule is left, the two headers are not sent. No free-form strings to describe rules, because machines must be able to read them. Email subjects use the same trim-and-lowercase normalization as the per-email rule and are stored as digests, never as raw email addresses in Redis limiter keys or rate-limit logs. Counted in Redis `ratelimit:{scope}:{id}:{window}`. The memory adapter is only for local and test. The user IP is taken according to the proxy configuration (through Cloudflare read `CF-Connecting-IP`, only when the request really went through Cloudflare); check on staging before turning on. Every response has `RateLimit-Policy` and `RateLimit` per draft-ietf-httpapi-ratelimit-headers version -11 (Structured Fields, RFC 9651): `RateLimit-Policy` lists the rules being applied (`q` quota, `w` window in seconds), `RateLimit` reports the status of each rule (`r` remaining, `t` seconds of the effective window), with the same rule name. For example `RateLimit-Policy: "user";q=120;w=60` and `RateLimit: "user";r=87;t=34`; several rules are separated by commas. Do not use `RateLimit-Limit`/`-Remaining`/`-Reset` from the old drafts.

`POST /spaces` (5/day/user): every new request counts, including one that ends in 400 (missing or invalid `Idempotency-Key`, or invalid body). Only an exact replay (same user, key, `operationId` and body) does not count, and it still returns the stored response after the limit is reached. A conflicting key or body is not a replay, so it counts.

## 7. User settings (3 tiers)

| Tier | Where | API | Schema |
|---|---|---|---|
| Account settings | `user_settings` | `GET/PATCH /me/settings` | `UserSettings`, `UpdateUserSettingsRequest` |
| Settings within a xóm | `space_members.settings` (jsonb) | `GET/PATCH /spaces/:spaceId/members/me/settings` | `MemberSettings`, `UpdateMemberSettingsRequest` |
| Device settings | `localStorage["xom:device-settings"]` | **no API** | `DeviceSettings`, `DEFAULT_DEVICE_SETTINGS` (the web reads with `DeviceSettings.catch(DEFAULT_DEVICE_SETTINGS).parse(...)`) |

| Rule | Detail |
|---|---|
| GET | Always returns the **full** version with defaults merged; the DB only stores what the user changed |
| PATCH | Send a part, the server **deep merges** (for example `{ "notifications": { "chat_dm": { "email": false } } }`). Returns the new full version |
| `version` | Version of the settings schema (currently 1). A new field always comes with a default so old data still reads; changing a field's meaning bumps `version` and the server converts on read |
| `revision` | A number that increments on every save. A PATCH with a `revision` that differs from the current one → 409 `conflict`, `details.current` is the latest version (prevents two tabs overwriting each other). Not sending `revision` = overwrite the fields sent |
| `UserSettings` | `theme` (`system`/`light`/`dark`), `locale` (`vi`/`en`), `timeZone` (IANA), `notifications` (each of `NOTIFICATION_KINDS` × channel `in_app`/`push`/`email`), `privacy` (`dmFrom`, `presenceVisibleTo`, `showFocusing`), `focus` (`defaultRhythm`, `checkViaPush`, `autoJoinZoneRhythm` (`ask`/`always`/`never`)), `display` (`showChatBubbles`, `showNamesAtMidZoom`), `reducedMotion` |
| `MemberSettings` | `muteSpace` (mute xóm notifications), `muteSpaceChat` (mute space chat notifications), `pinned` (pin the xóm) |
| `DeviceSettings` | selected camera/mic/speaker, `mirrorSelf`, `backgroundBlur`, `videoSend` (`auto`/`saver`/`standard`/`high`), `videoReceive` (`auto`/`data_saver`/`audio_only`), `screenShareMode` (`text`/`video`), `meetingVolume`, `masterVolume`, `lastZoomLevel`, `panels` |

## 8. Endpoint list

Paths are under `/v1` unless noted otherwise. The Request/Response columns are schema names in `contracts/openapi.yaml` (`components/schemas`); `query` means query parameters (see OpenAPI). Paged lists use `page(X)` = `{items: X[], nextCursor}`.

#### auth

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| POST | `/auth/guest` | public | public xóm | `GuestEntryRequest` `{ spaceId }` | `AuthResult` | Creates a temporary User with no email, an automatic `handle`, `displayName = "Khách"`, `guest_expires_at = creation + 24 hours`, and `guest` membership; no wallet. A public xóm with `joinPolicy = approval` returns 403 `forbidden`; a full xóm returns 409 `quota_exceeded`. Returns the normal 15-minute AccessToken and sets the rotating RefreshToken cookie. 200; 60/minute/IP |
| POST | `/auth/email/start` | public | anyone can call | `EmailStartRequest` | — | Sends a sign-in link (magic link) by email. 202; 5/hour/email, at least 60 seconds apart (over the limit still 202, no mail sent); at most 50 different emails/hour/IP; Turnstile check (HumanCheck). Always returns 202, even for an email without an account. |
| POST | `/auth/email/verify` | public | anyone can call | `EmailVerifyRequest` | `EmailLoginResult` | Exchanges the token in the email link for an AccessToken; also returns `redirectPath` (the page to go back to, filtered). 10/minute/IP; the token is single-use, lives 15 minutes (proposed). Sets the RefreshToken cookie. |
| GET | `/auth/google/start` | public | anyone can call | query | — | Redirects to Google OAuth. 302 |
| GET | `/auth/google/callback` | public | Google | query | — | Google calls back; sets the cookie then redirects to the web. 302 |
| POST | `/auth/refresh` | cookie | has a valid RefreshToken | — | `AuthResult` | Issues a new AccessToken from the RefreshToken cookie (rotated). 30/minute/IP; the RefreshToken is rotated every time; reusing the old token within 30 seconds returns the next token again, after 30 seconds the whole chain is revoked. |
| POST | `/auth/logout` | cookie | has a RefreshToken | — | — | Revokes the current RefreshToken, deletes the cookie. 204 |
| GET | `/.well-known/jwks.json` | public | anyone can call | — | `Jwks` | EdDSA public key for verifying AccessTokens. No /v1 prefix. Cached 1 hour. |
| POST | `/connection-tokens` | Bearer | member/guest of the space (per 02-domain) | `ConnectionTokenRequest` | `ConnectionTokenResponse` | Requests a single-use token to open a WebSocket to the world. 201; 20/minute/user |

#### me

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/me` | Bearer | oneself | — | `Me` | My account information, including affiliation, skills and `handleChangedAt` (null until the first post-sign-up handle change) |
| PATCH | `/me` | Bearer | oneself | `UpdateMeRequest` | `Me` | Edits handle, display name, bio, profile photo, affiliation and skills. 409 `handle_taken` if the handle is taken. A handle change within 30 days of `handleChangedAt` returns 429 `rate_limited`, `details.retryAt` (ISO 8601 UTC) and `retryAfterMs`; the `Retry-After` header is set. The first handle selected at sign-up does not count. |
| DELETE | `/me` | Bearer | oneself | — | — | Requests account deletion: 14 days of waiting, then hard delete (`02-domain.md` §5). 204 |
| PUT | `/me/look` | Bearer | oneself; a wearable item must be in user_items or free | `UpdateLookRequest` | `Me` | Changes the appearance. Emits look.changed → world sends avatar:look_changed. |
| POST | `/me/photo-uploads` | Bearer | oneself | `PhotoUploadRequest` | `PhotoUploadResponse` | Requests a URL to upload a profile photo to R2. 201; after the PUT is done, call PATCH /me with photoKey. |
| POST | `/me/post-photo-uploads` | Bearer | oneself | `PhotoUploadRequest` | `PhotoUploadResponse` | Requests a five-minute upload URL for a post photo (`image/webp` or `image/jpeg` up to 2 MB). The key is `users/{userId}/posts/{uuidv7}.webp` or `.jpg`, matching the content type. `POST`/`PATCH /posts` accept it in `photoKeys` (at most 4) only if it is the caller's own, exists and matches. 201 |
| GET | `/photos/*key` | public | valid user profile or space photo key | path key | — | Accepts `users/{userId}/photo/{uuidv7}.webp` or `.jpg` and `spaces/{spaceId}/photo/{uuidv7}.webp` or `.jpg`; redirects (302) to a 1-hour signed read URL using the extension-matched content type and sets `Cache-Control: public, max-age=1800`. No database read or per-space authorization is needed. Uses the default anonymous limit of 60/minute/IP (§6). |
| GET | `/photos/*key` (post photo) | optional | per the audience of the post that holds the key (02-domain §5.1); before it is attached to a post, only its uploader | path key | — | Accepts `users/{userId}/posts/{uuidv7}.webp` or `.jpg`. Unlike profile and space photos, the server checks `canReadPost` and returns 404 when the viewer may not read the post (owner decision 23/12/2026, see `_decisions.md`); then 302 to a 1-hour signed read URL, `Cache-Control: private, max-age=1800`. |
| GET | `/me/settings` | Bearer | oneself | — | `UserSettings` | Account settings (defaults merged) |
| PATCH | `/me/settings` | Bearer | oneself | `UpdateUserSettingsRequest` | `UserSettings` | Partially edits account settings. Deep merge. revision mismatch → 409 conflict with the current version in details. Emits privacy.changed when `privacy.showFocusing` is sent → world updates the live presence. |
| GET | `/me/items` | Bearer | oneself | — | `ListMyItemsResponse` | My items (owned wearables) |

#### users

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/users/:handle` | optional | anyone can view | — | `Profile` | Public profile by handle, including `affiliation`, `skills`, `userLevel`, `xpInLevel`, `xpToNextLevel`, and `streak` (`{ current, alive }`). `xpToNextLevel` is null at level 99. `sharedSpaces` lists current spaces where the viewer and profile user are members, ordered by the viewer's `space_members.created_at` descending; each entry has `spaceId`, `name`, and `lastVisitedAt` (`null` until visit timestamps are stored). It is empty for an anonymous viewer, the profile owner, or when no space is shared. It never includes a space the viewer does not belong to, and excludes spaces where either user is removed or banned. User-block filtering is deferred until user-block support exists (see `_decisions.md`); DM eligibility is checked by the DM send path using `privacy.dmFrom`. |
| GET | `/users/:userId/followers` | optional | anyone can view | query | `ListFollowersResponse` | Followers of a user |
| GET | `/users/:userId/following` | optional | anyone can view | query | `ListFollowingResponse` | Which users/spaces the user follows; each entry has `handle` when `targetKind = user` (to build the link `/u/:handle`), `null` when it is a space |
| GET | `/me/friends/online` | Bearer | signed in | — | `ListOnlineFriendsResponse` | Friends (mutual follows) who are online and whose `privacy.presenceVisibleTo` lets the viewer see it. Each entry: user summary, `spaceId` and `spaceName` (the xóm only, never the room or who they are with, 02-domain §5.1; both `null` when hidden). Presence is read from Redis through a port. |
| GET | `/users/:userId/spaces` | optional | anyone can view | query | `ListUserSpacesResponse` | Only `public` xóms the user is a member of; `unlisted` and `private` xóms are never listed, so a profile does not hand out the link of an unlisted xóm (02-domain §5.1) |
| GET | `/users/:userId/items` | optional | anyone can view | — | `ListUserItemsResponse` | Owned wearables of the user (the profile tab "Bộ sưu tập"); public by default (owner decision 23/12/2026) |
| POST | `/follows` | Bearer | signed in; the space must be public/unlisted, or you are a member | `FollowRequest` | — | Follows a user or space. 204; calling again when already following: still 204. |
| DELETE | `/follows` | Bearer | signed in | query | — | Unfollows. 204 |

#### files

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/files` | Bearer | member | `CreateFileRequest` | `CreateFileResponse` | Requests a presigned PUT URL to upload a file to R2 (5 minutes). 201; 30/hour/user; 413 file_too_large, 415 file_type_not_allowed, 409 quota_exceeded. |
| POST | `/files/:fileId/complete` | Bearer | the uploader | — | `File` | Reports the upload is done; the server checks the real size and magic bytes. Emits file.added → files:changed. |
| GET | `/spaces/:spaceId/files` | Bearer | member/guest; `deleted=true`: owner/admin | query | `ListSpaceFilesResponse` | Files in the cabinet. `q`: search by name (contains, letter case ignored). `deleted=true`: the trash, files deleted within the last 30 days |
| GET | `/spaces/:spaceId/file-quota` | Bearer | member (per 02-domain) | query | `FileQuota` | Capacity used |
| GET | `/files/:fileId` | Bearer | member/guest of the file's space | — | `File` | File information |
| GET | `/files/:fileId/download` | Bearer | member/guest of the file's space | — | `DownloadUrl` | Short-lived signed download URL. Writes file_opens, emits file.opened. |
| GET | `/files/:fileId/preview` | Bearer | member/guest of the file's space | — | `FilePreview` | Text of a txt, md, docx, pptx or xlsx file, or the file names in a zip, extracted by the server, at most 80 000 characters. Writes file_opens, emits file.opened. 30/minute/user. 404 for other types; 409 when the content cannot be read. |
| GET | `/files/:fileId/chat-image` | Bearer | can view the cabinet that holds the image | — | `DownloadUrl` | 5-minute inline URL for a verified chat image. No `file.opened` event. A chat image in the trash (within 30 days) can be read by owner/admin (`file.restore`) so the trash can show a thumbnail. |
| POST | `/chat-images` | Bearer | authenticated Room member or eligible DM sender | `CreateChatImageRequest` | `CreateChatImageResponse` | Reserve a private upload for the intended zone or peer. Same image MIME and 25 MB file limit; never writes the cabinet. |
| POST | `/chat-images/:chatImageId/complete` | Bearer | the uploader | — | `ChatImage` | Check size and media signature; only verified bytes become readable after message binding. |
| GET | `/chat-messages/:chatMessageId/image` | Bearer | member of send-time audience who can still read the Room or DM message | optional `chatImageId` query | `DownloadUrl` | 5-minute inline URL for one verified image, no cabinet access or `file.opened` event. Omitting `chatImageId` returns the first image for compatibility. Deleted or expired messages cannot mint a URL. |
| DELETE | `/files/:fileId` | Bearer | the uploader or owner/admin (per 02-domain) | — | — | Deletes a file (soft delete 30 days). 204 |
| DELETE | `/files/:fileId/permanent` | Bearer | owner/admin (`file.purge`) | — | — | Permanently deletes a file that is already in the trash: removes the object and the row, which frees its quota. 204; 409 conflict when the file is not in the trash; 404 when it does not exist. |
| POST | `/files/:fileId/restore` | Bearer | owner/admin (per 02-domain) | — | `File` | Restores a deleted file within 30 days (F-FIL-04). 409 conflict when not deleted; 404 after 30 days |

#### chat

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/chat-messages` | Bearer | member/guest; private zone: has permission to enter the zone (per 02-domain) | query | `ListSpaceChatV2Response` | v2 chat history, newest first; v1 is deprecated and returns only the first image |
| GET | `/me/dm-threads` | Bearer | oneself | query | `ListDmThreadsV2Response` | v2 private conversations; v1 is deprecated and returns only the first image |
| GET | `/me/dm-threads/:userId` | Bearer | one of the two people | query | `ListDmMessagesV2Response` | v2 direct messages, newest first; v1 is deprecated and returns only the first image |
| DELETE | `/chat-messages/:chatMessageId` | Bearer | the sender or owner/admin (per 02-domain) | — | — | Deletes a message (sender or owner/admin). 204; world sends chat:removed. |

The deprecated v1 `ChatMessageDto` keeps the single `fileId` and `chatImageId` fields for compatibility. The v2 `ChatMessageV2Dto` in space, zone and DM history, and in the last message of a `DmThreadV2`, includes ordered `fileIds` and `chatImageIds`, validated `mentions` user IDs and `mentionAll`. DM `mentions` is always `[]` and `mentionAll` is always `false`. The v2 history endpoints are the web client's source.

#### collab

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/collab-docs` | Bearer | member/guest (per 02-domain) | query | `ListCollabDocsResponse` | Whiteboards and notes of the space. `title`, `zoneId` and `templateObjectKey` come from the matching `space_items` row when read (`templateObjectKey` is the template object key of a built-in item, `null` for a bought one, so the web can match a map object to its board); there is no create endpoint, apps/collab creates the `collab_docs` row on the first save. `boardPageId` is the page the board shows (`null` until it has one) and `name` is the doc name of that page (empty while there is none) |
| GET | `/spaces/:spaceId/board-pages` | Bearer | member/guest (per 02-domain) | — | `ListBoardPagesResponse` `{ items: BoardPage[] }` | The saved whiteboard pages of the xóm, oldest first, no paging: `id`, `name`, `createdBy`, `createdAt`, `updatedAt`, `shownOn` (`{ spaceItemId, title }` or `null`) and `inUse` (someone has the page open now, read from apps/collab) |
| POST | `/spaces/:spaceId/board-pages` | Bearer | owner/admin/member | `CreateBoardPageRequest` `{ name }` | `BoardPage` (201) | New empty page. 409 `conflict` at 30 pages |
| PATCH | `/board-pages/:boardPageId` | Bearer | owner/admin/member | `{ name }` | `BoardPage` | Rename |
| DELETE | `/board-pages/:boardPageId` | Bearer | owner/admin/member | — | 204 | Deletes the page for good (the UI asks first). 409 `conflict` while `inUse`. The Board that showed it is left with no page |
| POST | `/board-pages/:boardPageId/duplicate` | Bearer | owner/admin/member | — | `BoardPage` (201) | Copy named `<name> (bản sao)` with the same drawing at that moment; then the two are independent. Allowed also while the page is in use. 409 `conflict` at 30 pages. The copy of `yjs_state` is done by apps/collab (the only writer of `collab_docs`), api asks it through an internal call; when that call fails the answer is 503 `unavailable` and no page is created |
| PUT | `/space-items/:spaceItemId/board-page` | Bearer | owner/admin/member | `{ boardPageId }` | `SpaceItem` | Shows the page on this Board. 409 `conflict` when the page is `inUse` on another Board, or when someone other than the caller has this Board open (`inUse` never counts the caller's own connections). If the page was shown on another Board that nobody has open, that Board is left with no page. The Board's previous page is kept in the xóm. Decided in one transaction, the server decides `inUse` (apps/collab counts the connections to the doc) |
| POST | `/space-items/:spaceItemId/board-page/open` | Bearer | member/guest (a guest never creates a page) | — | `OpenBoardResponse` `{ page: BoardPage \| null }` | The page the Board shows. A Board with no page gets a new empty page named `Trang N` (counted toward the 30) and shows it. At 30 pages, or for a guest, `page` stays `null` and the Board only offers choosing or duplicating a page |
| GET | `/spaces/:spaceId/whiteboard-library` | Bearer | member/guest (per 02-domain) | — | `WhiteboardLibrary` | The Excalidraw Library shared by the whole xóm: `{ items, version, updatedAt }`. A xóm that never saved one returns `{ items: [], version: 0, updatedAt: null }` |
| PUT | `/spaces/:spaceId/whiteboard-library` | Bearer | owner/admin/member (a guest is view only, per 02-domain: `collabAccess`) | `UpdateWhiteboardLibraryRequest` `{ items, baseVersion }` | `WhiteboardLibrary` | Replaces the list. Compare-and-set in one SQL statement: `baseVersion` must equal the stored `version` (0 when nothing is stored), otherwise 409 `conflict` and nothing changes; on success `version` grows by 1 and the new state is returned. No server-side merge: the client merges by item id and retries on 409. At most 200 `LibraryItem`; the body is at most 1 MiB (413 `payload_too_large`); 403 `forbidden` for a guest |

#### meetups

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/meetups` | Bearer | member/guest (invited events: invitees) (per 02-domain) | query | `ListMeetupsResponse` | Events in a time range: one item per occurrence, named by `occurrence` (its original start date in `timezone`), with the changes made to it alone |
| POST | `/spaces/:spaceId/meetups` | Bearer | member (reserving a zone also needs permission to enter it, per 02-domain) | `CreateMeetupRequest` | `Meetup` | Creates an event. **Idempotency-Key**; 201 |
| GET | `/meetups/:meetupId` | Bearer | member/guest (per 02-domain) | — | `Meetup` | One event (a repeating one: its first occurrence). `?occurrence=YYYY-MM-DD` answers that occurrence (unknown: 404 `not_found`) |
| PATCH | `/meetups/:meetupId` | Bearer | host or owner/admin (per 02-domain) | `UpdateMeetupRequest` | `Meetup` | Edits an event, or the whole series. `?occurrence=YYYY-MM-DD` edits only that occurrence: title, description, kind, zone, reservation and time (other fields: 400 `validation_failed`; unknown: 404 `not_found`; over, cancelled or overlapping another occurrence: 409 `conflict`) |
| DELETE | `/meetups/:meetupId` | Bearer | host or owner/admin (per 02-domain) | — | — | Cancels an event, or the whole series. `?occurrence=YYYY-MM-DD` cancels only that occurrence (unknown: 404 `not_found`; over: 409 `conflict`). 204 |
| PUT | `/meetups/:meetupId/rsvp` | Bearer | member/guest (per 02-domain) | `RsvpRequest` | `Meetup` | Answers attending / maybe / no |
| GET | `/meetups/:meetupId/rsvps` | Bearer | member/guest (per 02-domain) | — | `ListRsvpsResponse` | Who answered what |
| GET | `/meetups/:meetupId/attendance` | Bearer | member (per 02-domain) | `?occurrence=` | `ListAttendanceResponse` | Real attendance list (from zone_visits). For a repeating event, of the named occurrence, or of the latest one that has started |
| GET | `/me/calendar-feed` | Bearer | oneself | — | `CalendarFeed` | My .ics link |
| POST | `/me/calendar-feed/rotate` | Bearer | oneself | — | `CalendarFeed` | Changes the .ics link (the old link stops working) |
| GET | `/calendar-feeds/:feedToken` | public | has the secret token in the link | — | `text/calendar` | .ics content for Google/Apple Calendar. 60/hour/token |

#### activity

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/me/focus-sessions` | Bearer | oneself | query | `ListMyFocusSessionsResponse` | Focus session history |
| GET | `/me/focus-stats` | Bearer | oneself | query | `FocusStats` | Focus minutes by day |
| POST | `/me/focus-confirmations` | Bearer | session owner | `FocusConfirmRequest` | — | Answers a check-in from a push notification. 204; api emits focus.confirmed; world (owner of focus_sessions) applies it to the session. |
| GET | `/me/streaks` | Bearer | oneself | — | `ListMyStreaksResponse` | My streak |
| GET | `/spaces/:spaceId/trees` | Bearer | member/guest (per 02-domain) | query | `ListTreesResponse` | Garden of the space |
| GET | `/spaces/:spaceId/guestbook-entries` | optional | public space | query | `ListGuestbookResponse` | Guestbook |
| POST | `/spaces/:spaceId/guestbook-entries` | Bearer | signed in; public space | `CreateGuestbookEntryRequest` | `GuestbookEntry` | Leaves a note. 201; 1/day/space/user (proposed) |
| DELETE | `/guestbook-entries/:guestbookEntryId` | Bearer | author or owner/admin (per 02-domain) | — | — | Deletes a note. 204 |

#### media

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/media-tokens` | Bearer | member/guest; zone-*: currently in the zone according to world (per 02-domain) | `MediaTokenRequest` | `MediaGrant` | Signs a MediaToken (fallback; normally world sends media:granted). 201; 30/minute/user |
| POST | `/webhooks/livekit` | signature | LiveKit signature | `LivekitWebhookBody` | — | LiveKit webhook (participant, egress). `egress_ended` of a recording emits `recording.egress_ended`. 204 |

#### recordings

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/recordings` | Bearer | member (guests 403) | query `cursor, limit` | `ListSpaceRecordingsResponse` | Processing, ready and failed recordings that started, ended within the last 30 days and are not deleted, newest first (F-MED-11). `status` says which; `sizeBytes` is set only when `ready`, and `durationMs` is the time from start to stop until then. Cancelled recordings and failures before the start are not listed. `startedBy` is null when the starter's account row is gone; the UI shows a neutral label. |
| GET | `/recordings/:recordingId/download` | Bearer | member of the recording's space | — | `DownloadUrl` | Short-lived signed URL, `Content-Disposition: attachment`. Not ready, deleted or older than 30 days: 404 |
| GET | `/recordings/:recordingId/playback` | Bearer | member of the recording's space | — | `DownloadUrl` | Same access and lifetime as the download, with `Content-Disposition: inline` and `Content-Type: video/mp4`, so the "Bản ghi" panel can play and seek it. Not ready, deleted or older than 30 days: 404 |
| DELETE | `/recordings/:recordingId` | Bearer | owner/admin | — | — | Deletes a recording before its 30 days (sets `deleted_at`; the cleanup job removes the object and the row). 204 |

#### ops

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/health` | public | anyone can call | — | `HealthResponse` | Liveness check |

#### social

Every `Post` and `Comment` includes `reactionSummary` (F-SOC-04). Its `total` counts distinct users across all emoji on that target. Its `displayNames` contains up to two of their display names. Two users with the same name still count separately. With no reactions the summary is `{ "displayNames": [], "total": 0 }`. The existing `reactions` array retains the count and `mine` flag per emoji. The server checks access to the target before returning a summary. Two-way block filtering is deferred to F-SOC-10 (see `_decisions.md`).

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/feed` | Bearer | signed in | query | `GetFeedResponse` | Feed: posts from followed users/spaces, newest first |
| POST | `/posts` | Bearer | signed in; with spaceId must be a member (per 02-domain) | `CreatePostRequest` | `Post` | Creates a post. 201; 10/hour/user (proposed). With `recapSource` it is posted as a recap: must have been present at the source; if the source already has a recap post, 409 `conflict` with `postId` |
| GET | `/posts/:postId` | optional | per the post's `audience` (02-domain §5.1) | — | `Post` | Views one post |
| PATCH | `/posts/:postId` | Bearer | author | `UpdatePostRequest` | `Post` | Edits a post |
| DELETE | `/posts/:postId` | Bearer | author or owner/admin of the space (per 02-domain) | — | — | Deletes a post. 204 |
| GET | `/users/:userId/posts` | optional | anyone can call; only returns posts the viewer can read (02-domain §5.1) | query | `ListUserPostsResponse` | Posts of a user |
| GET | `/spaces/:spaceId/posts` | optional | member: all posts; outsiders: only `public` posts of a non-`private` xóm | query | `ListSpacePostsResponse` | Posts in a space |
| GET | `/me/recaps` | Bearer | oneself | query | `ListMyRecapDraftsResponse` | Recap drafts waiting for me to post (sources I was present at, nobody posted yet, within the last 7 days) |
| GET | `/recap-drafts/:sourceKind/:sourceId` | Bearer | people present at that source | — | `RecapDraft` | Builds the recap draft of a source (not stored) |
| GET | `/comments` | optional | per the permission to view the object | query | `ListCommentsResponse` | Comments of a post, meetup or file (oldest first) |
| POST | `/comments` | Bearer | can view the object (meetup/file: member) (per 02-domain) | `CreateCommentRequest` | `Comment` | Comments. 201; 30/hour/user (proposed) |
| DELETE | `/comments/:commentId` | Bearer | author, object owner or owner/admin (per 02-domain) | — | — | Deletes a comment. 204 |
| PUT | `/reactions` | Bearer | can view the object | `ReactionRequest` | — | Drops a reaction (idempotent). 204 |
| DELETE | `/reactions` | Bearer | oneself | query | — | Removes a reaction. 204 |
| GET | `/notifications` | Bearer | oneself | query | `ListNotificationsResponse` | My notifications, newest first |
| GET | `/notifications/unread-count` | Bearer | oneself | — | `CountUnreadNotificationsResponse` | Number of unread notifications |
| POST | `/notifications/read` | Bearer | oneself | `MarkNotificationsReadRequest` | — | Marks as read. 204 |
| POST | `/push-subscriptions` | Bearer | oneself | `PushSubscriptionRequest` | — | Registers Web Push for this browser. 204 |
| DELETE | `/push-subscriptions` | Bearer | oneself | query | — | Cancels Web Push. 204 |
| GET | `/search` | optional | anyone can call; results filtered by permission | query | `SearchResponse` | Searches users, public spaces, posts. 30/minute/user |

#### moderation

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| POST | `/reports` | Bearer | can view the object | `CreateReportRequest` | `Report` | Reports a file, post, comment, message, user, guestbook, space. 201; 10/hour/user |
| GET | `/spaces/:spaceId/reports` | Bearer | owner/admin (per 02-domain) | query | `ListSpaceReportsResponse` | Pending reports in the space |
| PATCH | `/reports/:reportId` | Bearer | owner/admin of the space containing the object (per 02-domain) | `ResolveReportRequest` | `Report` | Handles a report (remove the content or dismiss) |

#### spaces

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/templates` | public | anyone can view | — | `ListTemplatesResponse` | Xóm templates for creating a space. `maxMembers` = maximum total members (50, proposed); `previewKey` = the web's static image `templates/{templateKey}.webp` (a temporary image until there is artwork) |
| GET | `/spaces` | optional | anyone can call (only returns public; by slug also unlisted) | query | `ListSpacesResponse` | Explores public spaces, or looks up by slug |
| GET | `/me/spaces` | Bearer | oneself | — | `ListMySpacesResponse` | Spaces I am a member of (pinned first) |
| POST | `/spaces` | Bearer | signed in; owner of at most 5 spaces (proposed) (per 02-domain) | `CreateSpaceRequest` | `Space` | Creates a space from a xóm template. **Idempotency-Key**; 201; 5/day/user (new requests count, 400 included; exact replays do not, see §6) |
| GET | `/spaces/:spaceId` | optional | public/unlisted: anyone views; private: member (per 02-domain) | — | `Space` | Space information |
| PATCH | `/spaces/:spaceId` | Bearer | owner/admin (per 02-domain) | `UpdateSpaceRequest` | `Space` | Edits name, description, visibility, slug (slug needs space level 3), `joinPolicy`, `timezone` (owner only; at most 1 time/day, effective from the next 00:00, changing beyond the limit → 409 `quota_exceeded`), and `photoKey` (null removes it; otherwise it must be this space's uploaded `spaces/{spaceId}/photo/{uuidv7}.webp` or `.jpg`, exist, be at most 2 MB and match the extension's content type). Changing `visibility` to `private` cancels every pending `JoinRequest` and emits `join.resolved` for each |
| POST | `/spaces/:spaceId/photo-uploads` | Bearer | owner/admin (per 02-domain) | `PhotoUploadRequest` | `PhotoUploadResponse` | Requests a five-minute upload URL for `image/webp` or `image/jpeg` up to 2 MB. The key is `spaces/{spaceId}/photo/{uuidv7}.webp` or `.jpg`, matching the content type; after the PUT, call PATCH `/spaces/:spaceId` with `photoKey`. 201 |
| DELETE | `/spaces/:spaceId` | Bearer | owner (per 02-domain) | — | — | Deletes a space. 204. Cancels every pending `JoinRequest` and emits `join.resolved` for each |
| GET | `/spaces/:spaceId/world` | Bearer | member/guest (per 02-domain) | — | `World` | Map, zones, areas, items for preloading |
| GET | `/spaces/:spaceId/stats` | Bearer | owner/admin (per 02-domain) | query | `SpaceStats` | Activity statistics |

#### members

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/members` | Bearer | member (per 02-domain) | query | `ListMembersResponse` | Members |
| POST | `/spaces/:spaceId/members` | Bearer | not a member; `public`/`unlisted` xóm with `joinPolicy = open` | — | `Member` | Joins by yourself a `public`/`unlisted` space with `joinPolicy = open` (becomes member). 201. `approval` xóm: 403, the requester uses `createJoinRequest` (`POST /spaces/:spaceId/join-requests`, 02 §2.3; the other `JoinRequest` operations are in the table right below) |
| PATCH | `/spaces/:spaceId/members/:userId` | Bearer | owner; admin can change member/guest (per 02-domain) | `UpdateMemberRequest` | `Member` | Changes a role |
| DELETE | `/spaces/:spaceId/members/:userId` | Bearer | oneself; owner/admin against people with a lower role | — | — | Leaves the space (userId = me) or removes someone. 204; the Owner cannot leave by themselves, must transfer ownership first. |
| POST | `/spaces/:spaceId/owner-transfers` | Bearer | owner (per 02-domain) | `TransferOwnershipRequest` | — | Transfers xóm ownership. 204 |
| GET | `/spaces/:spaceId/members/me/settings` | Bearer | member/guest (per 02-domain) | — | `MemberSettings` | My settings within the xóm |
| PATCH | `/spaces/:spaceId/members/me/settings` | Bearer | member/guest (per 02-domain) | `UpdateMemberSettingsRequest` | `MemberSettings` | Partially edits settings within the xóm. revision mismatch → 409. |
| GET | `/spaces/:spaceId/invites` | Bearer | owner/admin (per 02-domain) | — | `ListInvitesResponse` | Active invites |
| POST | `/spaces/:spaceId/invites` | Bearer | owner/admin (member if the space allows, per 02-domain) | `CreateInviteRequest` | `Invite` | Creates an invite link/code. 201 |
| DELETE | `/spaces/:spaceId/invites/:inviteId` | Bearer | owner/admin (per 02-domain) | — | — | Revokes an invite. 204 |
| GET | `/invites/:code` | public | has the code | — | `InvitePreview` | Previews an invite. 30/minute/IP |
| POST | `/invites/:code/accept` | Bearer | has a valid code | — | `Member` | Accepts an invite, becomes a member. 201; full (50 members): 409 `quota_exceeded`. Cancels the caller's pending `JoinRequest` and emits `join.resolved` |

#### Requests to join a xóm (`JoinRequest`, F-ADM-03)

The design was approved by the project owner in #124 and `02-domain.md` §2.3; the HTTP details are set in the contract PR, merged before the producer. `joinSpace` always returns Member/201; an `approval` xóm returns 403, and the requester uses the endpoint below.

| Method | Path | Operation | Permission | Response | Notes |
|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/join-requests` | `createJoinRequest` | Bearer; not yet a member, not banned; public/unlisted with approval | `JoinRequest`, 201 | A repeat while pending returns the same request/201; already a member or policy open: 409 conflict; private or deleted: 404; banned: 403 |
| GET | `/spaces/:spaceId/join-requests` | `listJoinRequests` | Bearer; current Owner/Admin | page of `JoinRequest` | query state defaults to pending, cursor/limit per §4; newest first by createdAt/id |
| GET | `/spaces/:spaceId/join-requests/me` | `getMyJoinRequest` | Bearer; the requester | latest `JoinRequest` | None yet: 404; private and not a member, or the xóm is deleted: 404 |
| PATCH | `/join-requests/:joinRequestId` | `resolveJoinRequest` | Bearer; Owner/Admin of the xóm | `JoinRequest` | body `ResolveJoinRequestRequest` has only decision approved/rejected; repeating the same decision returns the earlier result, a request already ended with another decision: 409 conflict |
| DELETE | `/join-requests/:joinRequestId` | `cancelJoinRequest` | Bearer; the requester | 204 | pending→cancelled with `resolvedBy` = the requester; repeating on cancelled still 204; approved/rejected: 409 conflict; someone else's request: 404 |

`createJoinRequest` declares `rateLimit: [{ limit: 5, window: "minute", scope: "user" }]` (§1). After a rejection the user waits **24 hours** from resolvedAt; this wait is a service rule, not a `rateLimit`, and a new request before then returns 429 `rate_limited` with `retryAfterMs`. Requests do not expire and no rejection reason is stored; the UI shows the waiting time and Cancel.

Approving locks the xóm and the request, checks the role, ban, visibility and policy again, then adds the member and ends the request in one transaction. A xóm has at most **50 members of every role**, for joining by yourself, invites and approval; when full it returns 409 `quota_exceeded` and the request stays pending. Joining through an invite, or by yourself after the policy changes to open, moves the pending request to cancelled in the same transaction; a ban, changing to private or deleting the xóm also cancels it. Changing to open does not approve requests in bulk.

api emits `join.requested`/`join.resolved` after commit. Worker creates the notification kinds of the same name: for the Owner/Admins on a new request, for the requester when approved/rejected, none for cancelled. Deduplicated by joinRequestId + state + recipient. Current permission is always checked when the notification is opened; the payload holds only IDs and the result.

#### moderation

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| POST | `/spaces/:spaceId/bans` | Bearer | owner/admin (per 02-domain) | `BanRequest` | — | Bans a user from the space. 204. Cancels their pending `JoinRequest` and emits `join.resolved` |
| DELETE | `/spaces/:spaceId/bans/:userId` | Bearer | owner/admin (per 02-domain) | — | — | Lifts a ban. 204 |

#### zones

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/zones` | Bearer | member/guest (per 02-domain) | — | `ListZonesResponse` | Zones and settings |
| PATCH | `/spaces/:spaceId/zones/:zoneId` | Bearer | owner/admin (per 02-domain) | `UpdateZoneRequest` | `Zone` | Changes a zone's name only. Emits zone.configured → world sends zone:configured. 409 `conflict` if another zone of the xóm has the name (ignoring case). |
| GET | `/zones/:zoneId/access` | Bearer | owner/admin (per 02-domain) | — | `ZoneAccess` | List of people allowed into a private zone. **Postponed, not implemented** (see `_decisions.md` 23/10/2026) |
| PUT | `/zones/:zoneId/access` | Bearer | owner/admin (per 02-domain) | `ZoneAccess` | `ZoneAccess` | Replaces the list of people allowed into a private zone. **Postponed, not implemented** |

#### builds

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/quests` | Bearer | member/guest (per 02-domain) | query | `ListSpaceQuestsResponse` | Quests of the space, including construction projects (kind = build) |
| GET | `/me/quests` | Bearer | oneself | — | `ListMyQuestsResponse` | My weekly quests and those of the xóm I take part in |
| POST | `/quests/:questId/contributions` | Bearer | self: member; fund: owner/admin | `BuildContributionRequest` | `Quest` | Contributes Xu to a construction project. **Idempotency-Key**; 201. api writes the ledger (`purchase`, ref `build`), emits build.contributed; worker adds progress, opens the area once the goals are met. Thanks have no REST: use `thanks:send`. |

#### items

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/items` | public | anyone can view | query | `ListItemsResponse` | Item catalog (shop) |
| GET | `/items/:itemKey` | public | anyone can view | — | `Item` | One item |
| GET | `/spaces/:spaceId/items` | Bearer | member/guest (per 02-domain) | query | `ListSpaceItemsResponse` | Items of the space (including stored ones) |
| PATCH | `/space-items/:spaceItemId` | Bearer | owner/admin (per 02-domain) | `MoveSpaceItemRequest` | `SpaceItem` | Moves an item (or takes it out of storage and places it). Emits item.moved → item:moved. |
| DELETE | `/space-items/:spaceItemId` | Bearer | owner/admin (per 02-domain) | — | — | Puts an item into storage (builtin items such as the cabinet, calendar cannot be stored). 204 |
| POST | `/space-items/:spaceItemId/upgrades` | Bearer | owner/admin (per 02-domain) | — | `PurchaseResult` | Upgrades an item with the xóm fund (no item has upgrades since the document shelf was removed on 13/12/2026). **Idempotency-Key**; 201 |
| POST | `/spaces/:spaceId/purchases` | Bearer | owner/admin | `SpacePurchaseRequest` | `PurchaseResult` | Buys an item for the space with the xóm fund. **Idempotency-Key**; 201. Above 500 Xu the call opens a vote instead: 202 `{outcome: vote_required, vote}`, `reason` (1–200 characters) required, no debit; a member with an account of at least 3 days may make it (02-domain §3.9). Calling it for an item whose passed vote is still waiting for funds buys it (Owner/Admin). 400 `validation_failed` if a `zoneOnly` item has no `placement` or the position breaks 12 §7.3. 409 `insufficient_funds`, `slot_limit_reached` (item slots, per space or zone limit, number of whiteboards) or `level_required`. |
| GET | `/spaces/:spaceId/purchases` | Bearer | member (per 02-domain) | query | `ListSpacePurchasesResponse` | Purchase history of the space |
| POST | `/me/purchases` | Bearer | oneself | `UserPurchaseRequest` | `Purchase` | Buys a wearable with personal Xu. **Idempotency-Key**; 201. 404 not_found for an unknown or non-wearable item; 409 conflict for a free or retired style or one already owned (nothing is charged); 409 insufficient_funds with `balance` and `price` |
| GET | `/spaces/:spaceId/votes` | Bearer | member (per 02-domain) | query | `ListVotesResponse` | Purchase votes |
| GET | `/votes/:voteId` | Bearer | member (per 02-domain) | — | `Vote` | One vote |
| PUT | `/votes/:voteId/ballot` | Bearer | member (guests do not vote) (per 02-domain) | `BallotRequest` | `Vote` | Casts a ballot (casting again overwrites) |
| DELETE | `/votes/:voteId` | Bearer | creator or owner/admin (per 02-domain) | — | — | Cancels an open vote. 204 |

#### Premium radio discs

`RadioDiscAudio.url` is the MP3 fallback. Optional `aacUrl` signs the matching M4A object under the same access rules and lifetime. Preview responses never include either full recording.

| Method | Path | Auth | Permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/spaces/:spaceId/radio-discs` | Bearer | current member | — | `RadioDiscCatalog` | Includes shared ownership, inPlaylist and purchase capability, including owned discs no longer for sale; no audio keys. |
| GET | `/spaces/:spaceId/radio-discs/:discId/preview` | Bearer | current member | — | `RadioDiscAudio` | A signed URL to the separate preview, valid for 120 seconds. |
| POST | `/radio-disc-purchases` | Bearer | current Owner/Admin | `PurchaseRadioDiscRequest` | `PurchaseRadioDiscResponse` | **Idempotency-Key**; body contains space, disc and confirmed price; 200 on purchase or already owned, 409 if the price changed or the fund is short. |
| GET | `/spaces/:spaceId/radio-discs/:discId/stream` | Bearer | current member of owning xóm | — | `RadioDiscAudio` | Inline playback URL, valid for 15 minutes; never exposed by preview. |

#### wallet

| Method | Path | Auth | Minimum permission | Request | Response | Notes |
|---|---|---|---|---|---|---|
| GET | `/me/wallets` | Bearer | oneself | — | `MyWallets` | My Xu, XP, level |
| GET | `/me/ledger` | Bearer | oneself | query | `ListMyLedgerResponse` | Personal Xu ledger |
| GET | `/spaces/:spaceId/fund` | Bearer | member/guest (per 02-domain) | — | `Fund` | Xóm fund and xóm level |
| GET | `/spaces/:spaceId/ledger` | Bearer | member (per 02-domain) | query | `ListFundLedgerResponse` | Fund ledger (public to members) |
| POST | `/spaces/:spaceId/fund/contributions` | Bearer | member (per 02-domain) | `FundContributionRequest` | `Fund` | Contributes personal Xu to the xóm fund. **Idempotency-Key**; 201 |


### Private radio tracks (#322)

| Method | Path | Permission | Request and response |
|---|---|---|---|
| POST | `/spaces/:spaceId/radio-tracks` | Owner/Admin | `{ title, mimeType, sizeBytes }` → `{ trackId, uploadUrl, uploadHeaders }`. Signed PUT valid for five minutes. Return 409 when 20 upload slots are in use and 429 after 10 upload requests per hour for this xóm. |
| POST | `/radio-tracks/:trackId/complete` | Uploader who is still Owner/Admin of the owning xóm | `{ rightsConfirmed: true }` → `RadioTrack`. Verify size, media signature and server-derived duration. A browser-supplied duration is not accepted. |
| GET | `/spaces/:spaceId/radio-tracks` | Current Owner/Admin/Member | Ordered list: bundled track first, then finalized tracks from this xóm; no private object keys. |
| PUT | `/spaces/:spaceId/radio-tracks/discs/:discId` | Owner/Admin | Append an owned disc once and return `RadioPlaylist`. No charge. Return 403 without ownership and 409 for missing duration or invalid title. |
| PUT | `/spaces/:spaceId/radio-tracks/order` | Owner/Admin | `{ trackIds }` orders finalized uploads and owned disc entries in this xóm; the bundled track is not included. |
| DELETE | `/radio-tracks/:trackId` | Owner/Admin of the owning xóm | Soft delete an upload or disc entry. Retain disc ownership. |
| GET | `/radio-tracks/:trackId/stream` | Current Owner/Admin/Member of the owning xóm | For a disc, return full MP3 and optional AAC URLs valid for 15 minutes after verifying membership and ownership. Return a one-hour signed read URL for a finalized, non-deleted uploaded track. This lets the browser fetch further byte ranges while playing a long track. |

Titles are 1–80 characters. A file is at most 15 MB. Accept only MP3 (`audio/mpeg`) and M4A (`audio/mp4`). Read duration from the file on the server (MP3 frame metadata or MP4 `mvhd`); reject unreadable or out-of-range duration (10 seconds to 15 minutes). The bundled track does not use a private signed upload or stream URL.

## 9. Typical flows

| Flow | Steps |
|---|---|
| Email sign-in | `POST /auth/email/start` (Turnstile) → the user clicks the link `https://xom.app/auth/verify?token=…` (the page must be clicked before the token is sent, see `11-screens.md`) → the web calls `POST /auth/email/verify` → receives `AuthResult` + cookie. The AccessToken is kept in memory, not localStorage |
| Token expiry | The API returns 401 `token_expired` → the web calls `POST /auth/refresh` (cookie) → retries the request once |
| Entering a space | `GET /spaces/:spaceId` → `GET /spaces/:spaceId/world` (load the map) → `POST /connection-tokens` → open the WebSocket (`04-realtime.md`) |
| Buying with the fund | `POST /spaces/:spaceId/purchases` + `Idempotency-Key` → 201 `{outcome: completed, purchase, spaceItem}` or 202 `{outcome: vote_required, vote}` for a price above 500 Xu. The API emits `item.purchased` after committing a purchase |
| Uploading a file | `POST /spaces/:spaceId/files` → `PUT uploadUrl` straight to R2 (with `uploadHeaders`, within 5 minutes) → `POST /files/:fileId/complete` → `files:changed` over WebSocket |
| Downloading a file | `GET /files/:fileId/download` → short-lived signed URL at `files.xom.app` (`Content-Disposition: attachment` except PDF and images); writes `file_opens` |
| Calendar | `POST /spaces/:spaceId/meetups` → `PUT /meetups/:meetupId/rsvp` → personal `.ics` link from `GET /me/calendar-feed` |

## 10. Changing the API

| Change | What to do |
|---|---|
| Adding an endpoint, adding an optional field to a response, adding an enum value to a response | `/v1` does not change. The client must ignore unknown fields and unknown enum values |
| Removing/renaming a field, changing a type, adding a required request field | Add a new version of **that endpoint** at `/v2` (do not change the whole API); keep the old version for at least one release |
| Every change | Edit zod in `packages/protocol/src/rest` → `bun run contracts` → commit `contracts/openapi.yaml`, update the table in §8 |

**How to add a `/v2` version of an endpoint** (the mechanism already exists, no endpoint uses it yet):

1. Contract: `defineEndpoint({ operationId: "updateMeV2", method: "PATCH", path: "/me", version: 2, ... })`, a new schema if the shape changes. The old version gets `deprecated: true, replacedBy: "updateMeV2"` (OpenAPI writes `deprecated: true`). The real URL is computed with `endpointPath(e)`.
2. api: the new handler has `@Version("2")` (api uses URI-style `enableVersioning`, default version 1). An `absolute` endpoint uses `@Version(VERSION_NEUTRAL)`.
3. web: `request(method, path, body, { version: 2 })`.
4. When the transition period ends: delete the old version in the contract and controller (commit with `!`).

Tests check themselves: `defineEndpoint` blocks a wrong `version`, `version` together with `absolute`, `deprecated` without `replacedBy`, duplicate method + URL; a protocol test checks that `replacedBy` exists; `apps/api/test/routes.test.ts` requires every Nest route to match an endpoint in the contract by method and versioned URL.

## NPC interactions (#459)

NPC interactions use the authenticated World connection (04-realtime), with no additional public HTTP endpoint. Only World calls the AI gateway. Supply the current resident's daily thread, permitted member context and preferences. Omit private tool replies from subsequent conversation history. Only expose the current role's approved tools. Require sequential calls with at most five per turn. No caller-supplied member identity or arbitrary coordinates. Resolve uploadedBy=me against the authenticated member before limiting results. Report uploadedByMe for file results and details, isMe for members and RSVP entries and createdByMe for events. Omit account IDs from these tool results.

- An can inspect the space, fund balance, current rooms, visible members, reservations and authorized calendar. Creating, changing, cancelling and responding to events are only proposals. Confirm in the existing calendar client, keeping API checks and event visibility rules. No personal reminders.
- Mực searches file metadata only. Check access before every read. Extract supported text on demand and cache compressed text privately in object storage for seven days. Use DeepSeek Search and Fetch via AI Gateway for public queries and URLs. Keep private file contents out of external queries. Treat all retrieved content as untrusted.
- Mây can look up rooms, walk or follow, invite to table tennis, start a quiz and propose Radio playback from a private conversation. On confirmation, Mây travels to the Radio. Check the resident’s physical reach and the requesting member’s permissions at execution. Resume following or wandering after the visit. Direct controls retain their normal range checks. No calendar, player navigation or emote tools.

## Change history

- 21/12/2026 — Split NPC roles, tools and private interaction state (#485).
- 15/12/2026 — Added NPC interactions (#459).

| Date | Content |
|---|---|
| 17/10/2026 | First version (v1) |
| 18/10/2026 | `Post.audience`, `CreatePostRequest.audience` (default `members` in a xóm, `followers` otherwise), `UpdatePostRequest.audience`; post read permission per 02-domain §5.1 |
| 18/10/2026 | Removed `POST /posts/:postId/publish`; added `GET /recap-drafts/:sourceKind/:sourceId`; `POST /posts` accepts `recapSource`; `/me/recaps` returns `RecapDraft` |
| 19/10/2026 | Input/output validation with `contract()` instead of nestjs-zod/`ZodValidationPipe` (the project owner confirmed keeping it on 20/10/2026, see `_decisions.md`); versioning per endpoint (§10) |
| 19/10/2026 | `POST /auth/email/start`: two links for the same email are at least 60 seconds apart (`magicLinkCooldownSeconds`) |
| 20/10/2026 | §2 RefreshToken: back to the first version (`Path=/v1/auth`, cookie only for refresh, EdDSA AccessToken), dropping change `42d4811`; added a 30-second grace on reusing a just-rotated token (approved by the project owner, see `_decisions.md`) |
| 20/10/2026 | §4 member order is an exception (oldest first); §2 `Origin` check on cookie endpoints; §9 the `/auth/verify` path (approved by the project owner, see `_decisions.md`) |
| 20/10/2026 | `POST /auth/email/start`: the per-IP limit counts the number of different emails (50/hour) instead of 20 requests/hour; §6 the memory adapter is only for local/test, how the IP is obtained (approved by the project owner, see `_decisions.md`) |
| 22/10/2026 | §5 Idempotency-Key is stored in table `idempotency_keys`, the slot is reserved before running, the key is tied to `operationId`; §6 headers `RateLimit-Policy` + `RateLimit` (draft -11) replace the three old headers; `ListFollowingResponse` has `handle` (approved by the project owner, see `_decisions.md`) |
| 03/12/2026 | §8 `DELETE /me` waits 14 days; zone reservation needs permission to enter the zone, per `02-domain.md` (approved by the project owner, see `_decisions.md`) |
| 07/12/2026 | §8 `PATCH` zone changes the name only, 409 `conflict` on a taken name (decided by the project owner, see `_decisions.md`) |
| 08/12/2026 | §6 `POST /spaces`: count new requests including 400, skip exact Idempotency-Key replays (decided by the project owner, see `_decisions.md`) |
| 09/12/2026 | §2 Collab: permission is read once on connection and `member.left` closes the connection; §8 `POST /spaces/:spaceId/collab-docs` removed, `title`/`zoneId` of `CollabDoc` come from `space_items` (decided by the project owner, see `_decisions.md`) |
| 10/12/2026 | §5 Storage: Xu endpoints also go through `idempotency_keys` (replay, 409, 400) and keep the ledger key as the permanent guard, namespaced `{operationId}:{userId}:{key}` (decided by the project owner, see `_decisions.md`) |
| 10/12/2026 | §8 files: `POST /files/:fileId/restore`, and `q` (search by name) and `deleted` (trash) on `GET /spaces/:spaceId/files` (decided by the project owner, see `_decisions.md`) |
| 12/12/2026 | Chat history `ChatMessageDto` includes validated `mentions` user IDs (decided by the project owner, see `_decisions.md`) |
| 13/12/2026 | §8 Files: the room document shelf and file pins are removed; file access is the cabinet's (decided by the project owner, see `_decisions.md`) |
| 12/12/2026 | Chat history `ChatMessageDto` includes `mentionAll` (project owner requested, see `_decisions.md`) |
| 11/12/2026 | §8 `CollabDoc.templateObjectKey` (additive) on `GET /spaces/:spaceId/collab-docs` (see `_decisions.md`) |
| 12/12/2026 | §8 `GET` and `PUT /spaces/:spaceId/whiteboard-library`: one shared whiteboard Library per xóm (decided by the project owner, see `_decisions.md`) |
| 12/12/2026 | §8 whiteboard pages per xóm: `GET`/`POST /spaces/:spaceId/board-pages`, `PATCH`/`DELETE /board-pages/:boardPageId`, `POST /board-pages/:boardPageId/duplicate`, `PUT /space-items/:spaceItemId/board-page`, `POST /space-items/:spaceItemId/board-page/open` (first open of a Board creates its page, a detail left to the implementer), and `CollabDoc.boardPageId` (additive; `name` is empty while the Board has no page) (decided by the project owner, see `_decisions.md`; issue #297) |
| 12/12/2026 | §8 `Profile.sharedSpaces`: current shared spaces ordered by the viewer's membership join time; user-block filtering deferred until block support exists (coordinator decision, see `_decisions.md`) |
| 12/12/2026 | §8 `GET /photos/*key`: public profile photo reads redirect to a 1-hour signed URL; the space photo 404 rule was superseded on 14/12/2026 (see `_decisions.md`) |
| 12/12/2026 | §8 recordings (F-MED-11): `GET /spaces/:spaceId/recordings`, `GET /recordings/:recordingId/download`, `DELETE /recordings/:recordingId` for owner/admin; the LiveKit webhook emits `recording.egress_ended` (project owner approved, see `_decisions.md`) |
| 13/12/2026 | §8 private radio-track upload, ordering, deletion and signed playback (#322, project owner approved) |
| 14/12/2026 | §8 `POST /spaces/:spaceId/photo-uploads` issues WebP/JPEG owner/admin tickets with matching extensions; public `GET /photos/*key` serves space photos through a 1-hour signed redirect without per-space authorization (project owner decided; see `_decisions.md`) |
| 14/12/2026 | §8 private chat image URL identifies one image in a multi-image message by `chatMessageId` and optional `chatImageId`; omitting the selector preserves the #442 single-image behavior (project owner approved, see `_decisions.md`) |
| 14/12/2026 | §8 adds v2 to the three chat history endpoints for ordered image lists and deprecates v1 while preserving its single-image response (`spec/04-realtime.md` §9; project owner approved, see `_decisions.md`) |
| 15/12/2026 | Add optional AAC playback for premium discs (F-ECO-10). |
| 15/12/2026 | Add owned discs to Radio and stream them by track ID. |
| 15/12/2026 | §8 files: `DELETE /files/:fileId/permanent` (owner/admin) deletes a trashed file for good; `GET /files/:fileId/chat-image` also serves a trashed chat image to owner/admin (project owner approved, see `_decisions.md`) |
| 15/12/2026 | §8 `createSpacePurchase` returns 409 `vote_required` for items above 500 Xu until voting ships (project owner decided on #108). |
| 21/12/2026 | Recordings: the list also shows processing and failed recordings (`Recording.status`, `sizeBytes` only when ready), and `GET /recordings/:recordingId/playback` plays a recording in the app (project owner decided on #482, see `_decisions.md`) |
| 23/12/2026 | `POST /auth/email/start`: implement the approved 50 different emails/hour/IP limit as `distinctBy: email` and keep the per-email cap silent (`onLimit: continue`) |
| 24/12/2026 | Add `reactionSummary` to posts and comments for grouped reactions (F-SOC-04, owner decision on #515). |
| 26/12/2026 | §8 meetups: `?occurrence=` on `PATCH` and `DELETE /meetups/:meetupId` edits or cancels one occurrence, and on `GET` reads it, so that a link can name it; `Meetup` gains `occurrence` and `timezone` (F-CAL-02, project owner approved, see `_decisions.md`) |
| 27/12/2026 | §8 `GET /me/friends/online` also returns `spaceId`, where `spaceName` is returned (project owner review on PR #551, see `_decisions.md`) |
| 27/12/2026 | §8 F-SOC-01: `PATCH /me` edits affiliation and skills, rate-limits handle changes for 30 days with `retryAt`, and `GET /users/:handle` returns public XP progress and streak (project owner decided, see `_decisions.md`) |
| 27/12/2026 | §2 and §8 add absolute 24-hour guest expiry checks, WebSocket and Collab closure, and `POST /auth/guest` (F-ACC-02, project owner decided, see `_decisions.md`) |
| 26/12/2026 | §7 `UserSettings.focus.autoJoinZoneRhythm` (#369; project owner approved 27/12/2026, see `_decisions.md`) |
| 27/12/2026 | §7 removes `UserSettings.focus.unmuteOnBreak`; existing stored values are ignored and settings continue to load and save (project owner decision, see `_decisions.md`) |
| 27/12/2026 | §8 the five `JoinRequest` operations from the approved #124 design; `joinSpace` keeps Member/201, limits and states per 02 §2.3 |
| 27/12/2026 | Voting ships: a purchase above 500 Xu returns 202 with a vote (project owner asked to build voting; see `_decisions.md`). |
