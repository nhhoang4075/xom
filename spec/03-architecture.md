# 03 · Architecture

> Names follow `00-glossary.md`. Reasons and detailed comparisons: `docs/kien-truc.html`, `docs/index.html` (tabs Tech stack, "Hạ tầng" (Infrastructure)).

## 1. Overview

```
Browser (apps/web: Next.js + packages/world-view: Phaser 4)
  │ HTTPS REST        │ WSS (MessagePack)     │ WSS (Yjs)        │ WebRTC
  ▼                   ▼                       ▼                  ▼
apps/api (NestJS)   apps/world (Bun.serve)  apps/collab       LiveKit Cloud
  │                   │                       (Hocuspocus)         │ webhook
  ├── PostgreSQL ◄────┼───────────────────────┤                    ▼
  ├── Redis ◄─────────┤  presence, room locks, shared rhythms     apps/api
  ├── R2 (URL signing)│
  └── EventBus (Redis Streams `bus:activity`) ◄── world, api, collab
                         ▼
                    apps/worker: rewards, gatherings, streaks, calendar reminders, notifications
```

Web, api, world, collab, worker, Postgres, Redis run on Railway (Singapore, private network). WebRTC goes straight from the browser to LiveKit Cloud.

## 2. The apps

| App | Job | Does not do |
|---|---|---|
| `apps/web` | Pages, UI, assembles `MediaClient`, runs `packages/world-view` | Does not compute permissions, does not compute rewards |
| `apps/api` | REST: accounts, social, spaces, zones, items, buying and selling, files, calendar, signing `MediaToken`, LiveKit webhooks | Keeps no state in memory (can run multiple replicas) |
| `apps/world` | WebSocket: one `SpaceSim` per space (positions, collision, zones), tick 15 Hz, presence, chat, room lock/asking to enter, focus sessions, shared rhythms; emits `BusEvent` | Does not sign LiveKit tokens (asks api or uses the shared function in services), does not add Xu |
| `apps/collab` | Hocuspocus: syncs and stores `collab_docs`; emits `collab.contributed` | Also serves `/internal/board-docs/...` (connection count, copy and delete of a page drawing) to api only, guarded by `COLLAB_INTERNAL_SECRET`. Checks the token and the member's role once on connection (a guest is view only), and closes a person's connections when `member.left` arrives; no per-message permission check |
| `apps/worker` | Reads EventBus (consumer group): writes rewards, detects gatherings, streaks, quests, gardens, event attendance, notifications; calendar reminder jobs, cleanup of soft-deleted files; cleanup of expired `idempotency_keys` | Takes no requests from users |

A space is simulated by only **one** world process at a time (routed by `spaceId`). In the first phase only one world instance runs.

## 3. The packages and import rules

| Package | Contains | May import |
|---|---|---|
| `packages/core` | Pure rules: `rules` (rules by domain, one file per domain: `zone`, `focus`, `economy`, `permissions`…; constants + pure functions, see `02-domain.md`), `sim` (simulation of movement, collision, zones, proximity), `catalog`, `ports` | Nothing, except enum constants from `@xom/protocol/enums` (`import type` or pure constants) |
| `packages/protocol` | Zod schemas of realtime messages, `BusEvent`, REST DTOs, the MessagePack codec, the `contracts/` generator | `zod`, `@msgpack/msgpack` |
| `packages/services` | Use cases: `enterZone`, `purchaseItem`, `grantReward`, `startFocus`, `uploadFile`… taking ports and `db` as parameters | `core`, `protocol`, `db` |
| `packages/db` | Drizzle schema, migrations, queries | `drizzle-orm`, `protocol/enums` |
| `packages/adapters` | Port implementations with real SDKs and fakes | `core` (interface), SDKs |
| `packages/world-view` | Phaser 4: draws state, sends intent | `core`, `protocol`, `phaser` |
| `packages/ui` | Tokens and React components | React |
| `apps/*` | Assemble everything; call the factory of `packages/adapters` to choose adapters by env | Everything, except other apps |

Biome `noRestrictedImports` blocks: SDKs, `drizzle-orm`, `@nestjs/*`, `hono`, `bun`, `node:*` in `packages/core`; SDKs, `@nestjs/*`, `@xom/adapters` in `packages/services`.

## 4. Ports and adapters

| Port | Real adapter | Fake (local, test) |
|---|---|---|
| `MediaProvider` | LiveKit Cloud | fake token |
| `MediaClient` (browser) | livekit-client, @livekit/track-processors (camera background) | coloured box with a name |
| `Recorder` | LiveKit Egress → R2 | empty file |
| `ObjectStore` | R2 (S3 API) | disk directory, memory |
| `DocumentExtractor` | text from txt, md, docx, pptx, xlsx and the names in a zip, inside the process | the same |
| `HumanCheck` | Turnstile | always passes |
| `IdentityProvider` | Google OAuth, email magic link | pick an existing user |
| `Mailer` | email service over an **HTTPS API** (Resend proposed). No SMTP: Railway blocks outbound SMTP on the Free/Trial/Hobby plans, only opens it from the Pro plan | print the link to the console |
| `Notifier` | Web Push (VAPID, `web-push`) | records sends in memory |
| `PresenceStore` | Redis hash `presence:{spaceId}` | memory in dev/test |
| `EventBus` | Redis Streams | memory |
| `JobQueue` | BullMQ | runs immediately |
| `LlmProvider` (optional) | AI Gateway | fixed sentence |
| `Clock` | system clock | clock that can be fast-forwarded |
| `FileScanner` (after beta) | ClamAV | always clean |

Each port has a set of contract tests that runs for all of its adapters (`packages/adapters/test/*-contract.ts`). If an environment variable of a real adapter is missing, the app stops right at start-up; it does not silently fall back to the fake.

In `apps/api`, `AppModule` wires ports with DI tokens: `{ provide: MEDIA, useFactory: createMedia }`, the controller receives them through `@Inject(MEDIA)` and then calls the use case in `packages/services`. World and worker call the same use case, not through Nest.

## 5. Who writes which table

Each table is written by only one app; other apps read or send a `BusEvent`, except for the cases listed below. Column details: `06-data.md`.

| App | Writes |
|---|---|
| api | `users`, `user_settings`, `auth_identities`, `refresh_tokens`, `login_tokens`, `connection_tokens`, `idempotency_keys` (INSERT/UPDATE response), `follows`, `posts`, `comments`, `reactions`, `spaces`, `space_members`, `join_requests`, `space_invites`, `space_bans`, `zones`, `zone_access`, `items` (seed), `space_items`, `user_items`, `votes`, `vote_ballots`, `files`, `file_opens`, `chat_images`, `board_pages`, `whiteboard_libraries`, `meetups`, `meetup_rsvps`, `calendar_feeds`, `guestbook_entries`, `reports`, `push_subscriptions`, `radio_tracks`, `radio_discs` (seed only, no write API), `radio_disc_unlocks` |
| world | `zone_visits`, `chat_messages`, `chat_message_files`, `chat_message_images`, `focus_sessions`, `thanks`, `recordings` |
| collab | `collab_docs`, `collab_reward_updates` |
| worker | `gatherings`, `gathering_members`, `gathering_checks`, `reward_examinations`, `streaks`, `quests`, `quest_progress`, `quest_participants`, `space_areas`, `trees`, `meetup_attendance`, `notifications`; `idempotency_keys` (DELETE of expired rows only); `files` (DELETE of expired rows only, 06 §6); `radio_tracks` (DELETE of rows soft-deleted more than 30 days ago only); `chat_images` and `chat_message_images` (retention cleanup only, 06 §8) |
| api | `wallet_changes`: records both pending `wallet.changed` publications in the contribution transaction through `packages/services/economy` and removes each record after Redis acknowledges it. |
| api | `item_purchase_publications`: records pending `item.purchased` and fund `wallet.changed` in the purchase transaction. The API clears each record after Redis acknowledges both events. |
| api **and** worker | `wallets`, `ledger_entries`: api debits on purchase and posts both sides of a manual fund contribution, worker credits on reward; both go only through the functions in `packages/services/economy` (lock the wallet row with `SELECT … FOR UPDATE`, `idempotency_key` unique) |

Table- and column-level exceptions (only the actions listed, nothing more):

The project owner approved one narrow table-level exception on 12/12/2026: api owns `push_subscriptions`; worker may only DELETE a row after Web Push returns 404 or 410, through `deleteExpiredPushSubscription` in `packages/services`. Worker never inserts or updates these rows. api remains the only other writer.

| Column | Additional writer app | Reason |
|---|---|---|
| `notifications.read_at` | api (mark as read, delete on user request) | worker creates notifications, users read them over REST |
| `idempotency_keys` | api inserts and updates the response; worker only deletes rows older than 24 hours | both go through `packages/services/src/shared/idempotency.ts`; worker never inserts or edits a response |
| `files` | worker only deletes rows soft-deleted more than 30 days ago and uploads not completed within 24 hours, after deleting their objects | api owns the table; the purge goes through `packages/services/src/files/file-cleanup.ts`; worker never inserts or edits a file |
| `radio_tracks` | worker only deletes rows soft-deleted more than 30 days ago, after deleting their objects | api owns the table (upload, verification, order, soft delete); worker never inserts or edits a track |
| `recordings.deleted_at` | api (`DELETE /recordings/:id`, owner/admin); worker deletes expired rows after deleting their object | world owns the recording's life (consent, egress, status); deleting early and the 30-day cleanup are REST and job work |
| `space_items.state` | world (`item:set_state`: turn on the radio, turn projector pages…) | the state changes constantly and must go with the tick; api still owns all other columns |
| `connection_tokens.consumed_at` | world (consumes the `connectionToken` when the WebSocket opens, through `verifyConnectionToken` in `packages/services`) | a single-use token must be consumed atomically at the moment of connecting; api only INSERTs |
| `focus_sessions` when confirming over REST | none: api emits `focus.confirmed`, world applies it to the session | keeps exactly one writer app |

Temporary state lives in Redis, written by world: presence, room lock (`zonelock:{zoneId}`), request to enter (`knock:{zoneId}:{userId}`), the pass-through ticket after being accepted (`zonepass:{zoneId}:{userId}`), shared rhythm.

## 6. Main flows

**Entering a zone**
1. The client sends `avatar:move`. World (`SpaceSim`) sees the avatar step across the zone boundary.
2. A `private` zone where the user is not in `zone_access`, or a locked zone: world treats the boundary as a wall and sends `zone:blocked` with the reason (the client shows the **Xin vào** (Ask to enter) button if it is locked).
3. Allowed in: world writes `zone_visits`, emits `zone.entered`, sends `zone:entered` with the shared rhythm state, then sends the zone channel's `chat:history` separately; signs a `MediaToken` for `zone-{zoneId}` (sharing the function of `packages/services` with api) and sends `media:granted`.

**Room lock and asking to enter**
1. A person in the zone sends `zone:lock`. World writes Redis, emits `zone:locked` to the whole space (so the map shows the padlock).
2. A person outside sends `zone:knock`. World sends `zone:knocked` to everyone in the zone; someone answers with `zone:answer`. If nobody answers within 60 seconds it ends `expired`.
3. Accepted: the requester gets the right to pass the boundary until they leave the zone. When the last person leaves the zone the lock opens by itself (`zone:unlocked`).

**Opening a new area**: worker sees a construction project (`quests` of kind build) meet all goals → writes `space_areas`, emits `area.unlocked` → world reloads collisions and sends `area:unlocked` to the whole space.

**Xu rewards**
1. World/api/collab emit raw `BusEvent`s (`focus.ended`, `zone.left`, `thanks.sent`, `file.opened`, `collab.contributed`, `meetup.ended`…), without computing Xu.
2. Worker applies the rules in `packages/core/rules` (daily cap through Redis `cap:*`), calls `grantReward` (ledger + user wallet + 20% into the fund, one transaction, `idempotencyKey` derived from the event).
3. Worker publishes `wallet.changed` on the EventBus. World forwards it as `wallet:changed` to the user or the space that owns the fund.

**Fund publication**

API and worker record level increases on the fund wallet under its existing lock. API scans pending manual wallet changes and worker scans pending level increases at startup and every second. Both publish committed work through the EventBus with stable IDs and clear it after acknowledgement. World forwards the BusEvents and uses the committed fund level for join snapshots. See `06-data.md` §3 for write ownership and `_decisions.md` for deployment.

**Buying an item with the xóm fund**
1. The client calls `POST /v1/spaces/:spaceId/purchases` with an `Idempotency-Key`. For an item above the threshold a `vote` is created instead of buying immediately.
2. api calls `purchaseItem`: lock the fund wallet, write the ledger, subtract the balance, create `space_items`, commit.
3. api emits `item.purchased`; world sends `item:placed` to the whole space.

**Uploading a file to the cabinet**
1. `POST /v1/spaces/:spaceId/files` → api checks permission, capacity, type → returns a presigned PUT URL (5 minutes).
2. The browser PUTs straight to R2. Calls `POST /v1/files/:fileId/complete` → api checks the real size, writes `files`, emits `file.added` → world sends `files:changed`.

**Event reminders**: when api creates `meetups` it schedules a reminder job (JobQueue) 10 minutes before the start time; worker sends the notification and `meetup:starting` (the client shows an "Đi tới" (Go to) button).

## 7. Environments

| | local | staging | production |
|---|---|---|---|
| Adapters | all fakes, no network needed | real (LiveKit, staging R2 bucket) | real |
| Data | local Postgres + Redis, sample seed | Railway | Railway, daily backups, 7 copies kept |
| Deploy | `bun run dev` | automatically on merge to the main branch | when a release tag is added |

## 8. Other languages

Services written in Go/Python/Rust take part through `contracts/` (OpenAPI, AsyncAPI, JSON Schema generated from `packages/protocol`), read `BusEvent` from Redis Streams, authenticate with EdDSA JWTs using the public key at `/.well-known/jwks.json`. They must pass the contract test suite in `tools/contract-test`.

## 9. Scaling

- Phase 1 (up to ~100–150 people/space): one topic per space, one aggregated message per tick.
- Phase 2 (> 150–200 people/space, or k6 measures over budget): world assembles messages per connection with LOD by `camera:view`.
- World runs out of CPU: replace it with a Go version following the same protocol, running the same contract test suite.
