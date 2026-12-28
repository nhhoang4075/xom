# 03 · Architecture

Names follow spec/00-glossary.md. The packages under packages/ contain shared rules, contracts, use cases and adapters. The five apps assemble them and run on Railway.

## 1. Overview

| Browser connection | Destination | Protocol and purpose |
|---|---|---|
| Web application | apps/web | HTTPS; Next.js pages and UI |
| World | apps/world | WebSocket at /ws; MessagePack realtime messages and one SpaceSim per space |
| Collaboration | apps/collab | WebSocket; Hocuspocus and Yjs documents |
| Audio and video | LiveKit Cloud | WebRTC from the browser; apps/api signs MediaToken values and receives webhooks |

apps/api, apps/world, apps/collab and apps/worker publish and consume validated BusEvents through the EventBus. Redis Streams uses bus:activity. PostgreSQL is the durable record. Redis also carries rate limits, presence, reward caps, shared rhythm, user topics and BullMQ jobs. Private user uploads and recordings use Cloudflare R2.

Redis delivery is at least once. Each consumer group receives the stream independently; consumers within one group share entries. The worker uses group worker. Each World instance uses world:{instance}; each Collab instance uses collab:{instance}. A successful handler is acknowledged. Failures retry with full jitter, 30 seconds base and 10 minutes cap, and dead-letter after five total deliveries. The stream retains seven days and has a 500,000-entry safety ceiling; the dead-letter stream is capped at 5,000. Publication deduplication is atomic and uses bus:activity:published:{busEventId} for the retention period. World and Collab use blocking sleep while idle and wake to retry pending events; Worker uses the regular 2-second block.

## 2. The apps

| App | Responsibility | Boundaries |
|---|---|---|
| apps/web | Next.js pages and UI; assembles the browser MediaClient and packages/world-view Phaser scene | Sends intent to World. It does not compute permissions or rewards. |
| apps/api | NestJS REST for accounts, profiles, social, spaces, zones, items, economy, files, chat images, meetups, calendar feeds, moderation and media tokens; receives LiveKit webhooks | Calls packages/services and wires ports through Nest DI. It does not consume the EventBus. |
| apps/world | Bun.serve WebSocket server; one SpaceSim per active space, 15 Hz simulation, movement, collision, zones, presence, chat, focus, shared rhythm, room locks, recordings, residents and table tennis | Owns realtime state and calls packages/services for database operations. It emits and consumes BusEvents. It never computes Xu rewards. |
| apps/collab | Hocuspocus Yjs sync and durable collab_docs snapshots; records contribution evidence and publishes collab.contributed | Provides private /internal/board-docs operations to API, guarded by COLLAB_INTERNAL_SECRET. Verifies member access on connection and closes removed members after membership events. |
| apps/worker | EventBus consumer, notifications, rewards, gatherings, streaks, quests, area unlocks, meetup attendance/reminders and scheduled cleanup | Takes no user requests. Uses BullMQ for internal jobs. |

The deployed World has one replica, so every space simulation is on the same World process. The World runtime must route a space to only one process if replicas are added.

## 3. The packages and import rules

| Package | Responsibility | Imports |
|---|---|---|
| packages/core | Pure business rules, simulation, catalog and ports | Protocol enums and types; no SDK, database, runtime or framework |
| packages/protocol | Zod realtime messages, REST DTOs, BusEvent schemas, MessagePack codec and contracts generator | zod and @msgpack/msgpack |
| packages/services | Use cases receiving only required ports and database dependencies | core, protocol and db; no NestJS |
| packages/db | Drizzle schema, SQL migrations and queries | drizzle-orm and protocol enums |
| packages/adapters | SDK-backed and local/test implementations of ports | core interfaces and SDKs |
| packages/world-view | Phaser rendering and client intent | core, protocol and Phaser |
| packages/ui | Shared React primitives and design tokens | React |
| apps/* | Runtime assembly, routing, DI and app-specific listeners | Shared packages and app-specific frameworks; apps do not import other apps |

Within a package, aliases use #src/ and include file extensions. Cross-package imports use @xom/*; same-directory imports use ./ with the extension. Biome blocks framework and SDK imports from core, and SDK, NestJS and adapter imports from services.

## 4. Ports and adapters

| Port | Production adapter | Local or test adapter |
|---|---|---|
| Clock | wall clock | controllable fake clock |
| IdGenerator | UUIDv7 generator | deterministic or random test generator |
| Logger | console logger | test logger |
| MediaProvider | LiveKit Cloud token and room operations | fake token provider |
| MediaClient | livekit-client and @livekit/track-processors | local fake client and labelled box |
| Recorder | LiveKit Egress writing MP4 to R2 | FakeRecorder writing to disk storage |
| ObjectStore | Cloudflare R2 through the S3 API | local disk directory |
| HumanCheck | Cloudflare Turnstile | always-pass fake |
| IdentityProvider | Google OAuth | fake identity provider |
| Mailer | Resend HTTPS API | console mailer that prints the magic link |
| TokenSigner | EdDSA access-token signer and JWKS | test signer |
| Notifier | Web Push with VAPID | in-memory fake |
| PresenceStore | Redis hash | memory store |
| EventBus | Redis Streams | in-memory bus |
| JobQueue | BullMQ on Redis | in-memory queue |
| RateLimiter | Redis fixed-window counters | memory counter |
| RewardCapStore | Redis atomic cap reservation | memory store |
| UserTopic | Redis Pub/Sub on per-user channels | in-memory topic |
| ZoneRhythmStore | Redis hash with expiry | omitted when Redis is unavailable locally |
| CollabGateway | authenticated HTTP to apps/collab | unreachable or fake gateway |
| DocumentExtractor | in-process extraction from text, Markdown, DOCX, PPTX, XLSX and ZIP entry names | same extractor |
| NpcAssistant | optional AI Gateway client | no assistant when the gateway key is unset |
| FileScanner | ClamAV scanner | clean fake; scanner is not wired into upload flow |

The adapter factory rejects missing production configuration instead of selecting memory fakes. Email magic links use Mailer and login_tokens; IdentityProvider handles Google OAuth. API wires ports with DI tokens. World and Worker call the same service use cases directly.

## 5. Who writes which table

Each table has one owning app except the explicit column or retention exceptions below. DB cascades caused by deleting a parent row do not count as another app writing the child table. Full columns and index definitions are in spec/06-data.md §9.

| App | Tables and write scope |
|---|---|
| api | users, user_settings, auth_identities, refresh_tokens, login_tokens, connection_tokens (INSERT), idempotency_keys (INSERT/UPDATE response), follows, posts, comments, reactions, spaces, space_members, join_requests, space_invites, space_bans, zones, zone_access, items (catalog seed), space_items (except state), user_items, votes, vote_ballots, files, file_opens, chat_images, board_pages, whiteboard_libraries, meetups, meetup_rsvps, calendar_feeds, guestbook_entries, reports, push_subscriptions, radio_tracks, radio_discs (catalog seed), radio_disc_unlocks, wallet_changes, item_purchase_publications |
| world | zone_visits, chat_messages, chat_message_files, chat_message_images, focus_sessions, table_tennis_results, thanks, recordings and npc_turns, npc_events, npc_memories |
| collab | collab_docs and collab_reward_updates |
| worker | gatherings, gathering_members, gathering_checks, reward_examinations, streaks, quests, quest_progress, quest_participants, space_areas, trees and meetup_attendance |
| api and worker | wallets and ledger_entries through packages/services economy functions; api debits purchases and records fund contributions, worker credits rewards |

Narrow exceptions:

| Table or column | Additional writer | Allowed operation |
|---|---|---|
| push_subscriptions | worker | DELETE only after Web Push returns 404 or 410; api owns all other writes |
| idempotency_keys | worker | DELETE rows older than 24 hours; api inserts and updates the response |
| files | worker | DELETE soft-deleted rows older than 30 days and abandoned uploads older than 24 hours, after deleting their objects |
| radio_tracks | worker | DELETE soft-deleted rows older than 30 days, after deleting private objects |
| chat_images | worker | Delete expired or unbound image metadata after deleting its R2 object; dependent chat_message_images rows are removed by the database cascade |
| recordings.deleted_at | api | Set on owner/admin delete request; World owns recording lifecycle and Worker purges eligible rows and objects |
| space_items.state | world | Update interactive state; api owns all other columns |
| connection_tokens.consumed_at | world | Consume atomically as the WebSocket opens; api inserts the token |
| notifications.read_at | api | Mark read; api may also delete a notification at the user's request. Worker creates notifications. |
| focus_sessions after REST confirmation | world | API emits focus.confirmed; World applies it to the session. |

World publishes and consumes BusEvents for state that crosses app boundaries. Collab, Worker and API do not write World-owned tables directly.

## 6. Main flows

**Entering a zone**

1. The client sends avatar:move. World checks the boundary in SpaceSim.
2. World applies private-zone access and the room-lock gate. A blocked client receives zone:blocked; a locked door can show the Xin vào action.
3. On entry, World writes zone_visits, publishes zone.entered, sends zone:entered and chat:history, then signs and sends the MediaToken for zone-{zoneId}.

**Locked rooms**

1. An occupant sends zone:lock. World changes the lock state and broadcasts zone:locked.
2. An outside member sends zone:knock. World broadcasts the request; an occupant answers with zone:answer. The request expires after 60 seconds.
3. An accepted member may pass the locked boundary until leaving. The room unlocks when no occupant with unlock permission remains.

The data contract names zonelock:{zoneId}, knock:{zoneId}:{userId} and zonepass:{zoneId}:{userId} as shared Redis state. Current World code keeps this state inside SpaceSim; this differs from the Redis key contract.

**Opening an area**

Worker completes a build quest, writes space_areas and publishes area.unlocked. World reloads collision data and broadcasts area:unlocked.

**Xu rewards**

1. API, World or Collab publishes raw facts such as focus.ended, zone.left, file.opened, collab.contributed or meetup.ended.
2. Worker applies packages/core/rules, reserves daily/weekly caps in Redis and calls grantReward. Ledger entries, wallet balances and fund share commit in one database transaction.
3. Worker publishes wallet.changed. World forwards the event to the user or space fund owner.

**Fund publication**

API and Worker record committed fund-level increases under the wallet lock. API publishes pending manual wallet changes; Worker publishes pending level changes. Each removes its own acknowledged publication record or queue head. World forwards committed BusEvents and includes the committed level in join snapshots.

**Buying an item**

The client sends POST /v1/spaces/:spaceId/purchases with Idempotency-Key. A price over the voting threshold opens a vote. Otherwise API locks the fund wallet, writes the ledger and SpaceItem in one transaction, then publishes item.purchased. World broadcasts item:placed.

**Uploading a cabinet file**

API checks permission, type and capacity and returns a five-minute R2 PUT URL. The browser uploads directly to R2. On completion, API checks stored size, writes files and publishes file.added; World broadcasts files:changed.

**Meetup reminders**

API stores the meetup and enqueues reminder work. Worker sends the notification and meetup:starting at the scheduled time, including the 10-minute reminder.

## 7. Environments and deployment

| Environment | Adapters and data | Deployment |
|---|---|---|
| Local | Local PostgreSQL and Redis; fakes where enabled; sample data | bun run dev |
| Staging | Railway services and isolated service variables | Approved release policy deploys main after CI |
| Production | Railway services and real LiveKit, R2, Redis and Postgres configuration | Approved release policy deploys v* tags through GitHub Actions and Railway |

The Railway IaC currently declares web, api, world, collab and worker in asia-southeast1-eqsg3a, one replica each. PostgreSQL and Redis are dashboard-managed Railway templates outside .railway/railway.ts. DATABASE_URL points to xom_dev. API pre-deploy runs packages/db/src/migrate.ts and packages/db/src/seed/items.ts. World and Worker wait for the newest migration in their own image before starting; Collab does not wait for migration readiness.

Web, API, World and Collab set sleepApplication=true. Their first inbound request wakes a sleeping instance and may wait for startup. Worker sets sleepApplication=false because it has no inbound route and must keep consuming BusEvents and jobs. World and Collab use EventBus blocking sleep while idle. The current .railway/railway.ts source points all five services at GitHub main with checkSuites=false; this does not implement the approved release policy above.

## 8. Other languages

A service written in Go, Python or Rust uses contracts/ OpenAPI, AsyncAPI and JSON Schema generated from packages/protocol. It reads BusEvents from Redis Streams and verifies EdDSA JWTs with the public key at /.well-known/jwks.json. Contract tests in tools/contract-test check cross-language compatibility.

## 9. Scaling

- Phase 1 targets about 100–150 people per space: one topic per space and one aggregated message per tick.
- Above 150–200 people per space, or when k6 measurements exceed the budget, World assembles messages per connection with LOD based on camera:view.
- If World runs out of CPU, a Go implementation can replace it while keeping the protocol and contract test suite.
