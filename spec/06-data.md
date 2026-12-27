# 06 · Data: Postgres, Redis, R2

> Names follow `00-glossary.md`. Columns and constraints are defined in `packages/db/src/schema/*.ts` and the SQL migrations in `packages/db/drizzle/`. This file explains **why** and **who writes**. Code that differs from this file is a bug in the code; this file changes only by a decision of the project owner (`AGENTS.md`).
> Items marked "(proposed)" are designs set by the data agent on its own, awaiting the project owner's approval.

## 1. General conventions

| Convention | Content |
|---|---|
| Tools | PostgreSQL 17, Drizzle ORM `0.45.4`, drizzle-kit `0.31.11`, driver `drizzle-orm/bun-sql` (Bun.sql, no extra package). |
| Primary key | `id uuid` UUIDv7. The app generates it with `Bun.randomUUIDv7()`; the DB has `DEFAULT uuidv7()` (SQL function in migration `0000_extensions`, PG 18 has a built-in function of the same name) for services written in other languages. Pure join tables use composite primary keys, no `id`: `space_members`, `zone_access`, `space_areas`, `vote_ballots`, `gathering_members`, `quest_progress`, `meetup_rsvps`, `meetup_attendance`, `file_opens`. `items` uses `item_key`, `collab_docs` uses `name`. |
| Time | `timestamptz`. Every table has `created_at`; tables that are edited also have `updated_at` (Drizzle `$onUpdate`). Append-only tables (`ledger_entries`, `thanks`, `chat_messages`, `file_opens`…) have no `updated_at`. A "day" (streaks, reward caps) is computed in the time zone of the user or of the xóm (02 §6.5), stored as type `date`. |
| Enum | `pgEnum` built from the arrays in `@xom/protocol/enums` (`packages/db/src/schema/enums.ts`), values are not retyped. Type names: singular, `snake_case` (`role`, `ledger_reason`, `chat_channel`…). Open value sets or ones not yet in the glossary use `text` + `CHECK` (noted in §9). |
| JSON | `jsonb` columns are declared with `customType` (`_common.ts`): Drizzle's native `jsonb()` gets stringified twice with bun-sql. A test checks `jsonb_typeof = 'object'`. Things filtered often must be their own columns. |
| Deletion | User content is soft-deleted with `deleted_at` (posts, comments, files, chat_messages, guestbook_entries, spaces). Child relations use `ON DELETE CASCADE` by owner (space, user) so hard deletes can run during data cleanup. |
| Zone in the same space | Every table with `zone_id` and `space_id` uses a composite foreign key `(zone_id, space_id) → zones(id, space_id)`: it cannot point to a zone of another space. |
| Sorting indexes | Descending indexes are declared `.desc().nullsFirst()` to match Postgres's `ORDER BY … DESC` (otherwise Postgres does not use the index for sorting). |
| One writer app per table | Per `03-architecture.md` §5; details and exceptions in §3. |

## 2. Tables by group

The "Writes" column is the only app allowed to `INSERT/UPDATE/DELETE`. Other apps only read or emit a `BusEvent`.

### Identity

| Table | Purpose | Main columns | Notable constraints | Writes |
|---|---|---|---|---|
| `users` | Account + profile | `handle`, `handle_changed_at` (null until the first post-sign-up change), `email`, `display_name`, `photo_key`, `bio`, nullable `affiliation`, `skills` text array, `look` jsonb (`{}` = not chosen yet; otherwise a three-layer `Look`, `13-avatar.md` §6), `deletion_requested_at`, `deleted_at` | `handle` unique, `^[a-z0-9_]{3,30}$` (proposed); `email` unique, lowercase, may be null only after account deletion; `affiliation` is 1–80 characters when set; `skills` has at most 8 values, and PATCH validation enforces 1–24 characters per value and no case-insensitive duplicates | api |
| `users` | Account + profile | `handle`, `email`, `display_name`, `photo_key`, `bio`, `look` jsonb (`{}` = not chosen yet; otherwise a three-layer `Look`, `13-avatar.md` §6), `guest_expires_at`, `deletion_requested_at`, `deleted_at` | `handle` unique, `^[a-z0-9_]{3,30}$` (proposed); `email` unique and lowercase; null only when `guest_expires_at` is set for a guest or `deleted_at` is set for a tombstone; guest rows have no email | api |
| `user_settings` | `UserSettings`: settings that follow the account | `user_id` PK/FK, `settings` jsonb (only the part differing from defaults; defaults live in code), `version` int, `updated_at` | `version` increments on every write (protects against overwrites between two machines) | api |
| `auth_identities` | Sign-in methods | `provider` (`google` · `email` magic link, proposed), `provider_subject` | unique `(provider, provider_subject)`, unique `(user_id, provider)`; no password stored | api |
| `refresh_tokens` | Rotating refresh tokens | `token_hash` (SHA-256), `family_id`, `expires_at`, `rotated_at`, `revoked_at` | `token_hash` unique; reusing a rotated token ⇒ revoke the whole `family_id` | api |
| `login_tokens` | Magic link token, single use | `email`, `token_hash` (SHA-256), `redirect_path?`, `expires_at` (15 minutes), `consumed_at` | `token_hash` unique; `email` lowercase; consumed with one atomic UPDATE statement `WHERE consumed_at IS NULL AND expires_at > now` | api |
| `idempotency_keys` | Results of requests with `Idempotency-Key` (05 §5), including Xu operations (which also write the permanent `ledger_entries.idempotency_key`) | `user_id`, `key`, `operation_id`, `body_hash` (SHA-256 of the normalised body), `status_code?`, `response?` (jsonb), `created_at`, `completed_at?` | PK `(user_id, key)`; INSERT reserves the slot before running the operation, writes `status_code`/`response`/`completed_at` in the same transaction | api INSERT/UPDATE; worker DELETE of expired rows only (03 §5) |
| `connection_tokens` | Token for opening the WebSocket to world, single use | `token_hash` (SHA-256), `user_id`, `space_id`, `expires_at` (30 seconds), `consumed_at` | `token_hash` unique; consumed atomically as above; no FK on `space_id` (rows live very briefly, membership is re-checked on consumption) | api INSERTs; world sets `consumed_at` (column-level exception, `03` §5) |

### Social

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `follows` | Following a user or space | `follower_id`, `target_kind`, `target_user_id`, `target_space_id` | `target_kind` matches exactly one target column; no following yourself; unique per pair | api |
| `posts` | Posts | `author_id`, `space_id?`, `kind` (`text`·`recap`), `body`, `media` jsonb array, `audience`, `recap_ref_kind`, `recap_ref_id`, `deleted_at` | `audience` has no default in the DB (api chooses); posts in a xóm only `members`/`public`, personal posts only `followers`/`friends`/`public` (`posts_audience_shape`); `space_id`: hard-deleting the xóm deletes the posts with it. A recap must have `recap_ref_kind ∈ {gathering, meetup, focus_session}` + `recap_ref_id`; text must not. Indexes `(author_id, created_at DESC, id DESC)` and `(space_id, …)` for the feed | api |
| `comments` | Comments under a post, meetup, file | `target_kind`, `post_id`/`meetup_id`/`file_id`, `body` | `num_nonnulls(...) = 1` and matches `target_kind` | api |
| `reactions` | Reactions on a post or comment | `post_id`/`comment_id`, `emoji` | exactly one target; unique `(target, user, emoji)` | api |
| `notifications` | Notifications | `user_id`, `kind`, `space_id?`, `payload` jsonb, `dedupe_key`, `read_at` | `dedupe_key` unique (worker processes at least once) | worker creates; api only updates `read_at` and deletes (exception, §3) |

Recap drafts are **not** stored (decided 18/10/2026): api builds the draft when the user opens it (`GET /recap-drafts/:sourceKind/:sourceId`), and only `INSERT`s when the user posts (`POST /posts` with `recapSource`). This way `posts` has only one writer app and the feed does not have to filter drafts. Each source has at most **one** living recap post (partial unique index `posts_recap_source_uniq`): whoever posts first, the other people who were present see that post to react and comment. The part being edited is kept in the browser (localStorage) until posted.

### Space

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `spaces` | Xóm | `slug?` (nice link from level 3), `name`, `visibility`, `template_key`, `template_version`, `join_policy` (`open`/`approval`, default `open`), `timezone` (IANA, default the creator's time zone; nullable for now, until #128 has filled every xóm), `timezone_changed_at`, `pending_timezone?` (time zone waiting to take effect), `timezone_effective_at?` (the next 00:00 in the old time zone), `created_by`, `deleted_at` | `slug` unique `^[a-z0-9-]{3,40}$`; **exactly one owner** (see below); `pending_timezone` and `timezone_effective_at` both null or both set | api |
| `space_members` | Members + roles | PK `(space_id, user_id)`, `role`, `settings` jsonb (`MemberSettings`, only the part differing from defaults), `settings_version` integer, `invite_id?` | partial unique index `(space_id) WHERE role = 'owner'` (at most one) + constraint trigger deferred to COMMIT (at least one). Ownership can be transferred within one transaction | api |
| `join_requests` | Requests to join an `approval` xóm (#124) | `id` UUIDv7, `space_id`, `user_id`, `state` (`pending` by default / `approved` / `rejected` / `cancelled`), `created_at`, `resolved_at?`, `resolved_by?` | Unique `(space_id, user_id)` while pending; a pending state means `resolved_at` is null and there is no `resolved_by`. A final state requires `resolved_at`; `resolved_by` is the owner/admin who decided or the requester who cancelled, and null only for an automatic cancel or a deleted account. FKs to the space and user cascade, `resolved_by` is set null; indexes serve the queue by space/state/created_at/id and the latest request by user/space/created_at/id. No TTL and no rejection reason; a cancel deletes no row. | api |
| `space_invites` | Invites | `code` unique, `role` (cannot be `owner`), `max_uses`, `use_count`, `expires_at`, `revoked_at` | `use_count ≤ max_uses` | api |
| `space_areas` | Opened areas | PK `(space_id, area_key)`, `unlocked_at`, `quest_id?` | **Rows exist only for opened areas**; the lobby is always open and needs no row (proposed) | worker (construction projects complete in worker) |
| `zones` | Zone settings per space | `zone_key` (from Tiled `zone:<key>`), `name`, `privacy`, `mode` | unique `(space_id, zone_key)`; unique `(space_id, lower(name))`; unique `(id, space_id)` as the target of composite FKs. Only Owner/Admin change `name` and settings; **no** renaming with events | api |
| `zone_access` | List of people allowed into a `private` zone. World reads it when a user enters the xóm (`loadMemberProfile`) to build that person's zone entry permissions and sends them to that person in `space:snapshot.zoneAccess` and `zone:access_changed` (`04-realtime.md` §6) | PK `(zone_id, user_id)`, `granted_by` | | api |

`zones` rows are created when a space is created, one row for each `zone:<key>` in the map, `name` taken by default from the template. When zones are added by raising `template_version`, api adds the missing rows.

### Items

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `items` | Catalog (a copy of `packages/core/src/catalog/{items,wearables}.ts`) | PK `item_key`, `kind`, `function?`, `layer?`, `name`, `price?` (null = not sold), `footprint_w/h`, `utility`, `scenery`, `min_space_level`, `max_level`, `data` jsonb (the rest of the catalog), `retired_at` | furniture: has a footprint, no `layer`; wearable: has `layer` (`body`, `outfit`, `hair`, enum `look_layer`), no `function`. Rows are never deleted | api (only through the seed) |
| `space_items` | Items of a xóm (on the map or in the xóm storage) | `space_id`, `item_key`, `zone_id?`, `tx?`, `ty?`, `dir`, `stored_at?`, `builtin`, `template_object_key?`, `board_page_id?`, `level` 1–3, `state` jsonb, `placed_by`, `ledger_entry_id?`, `vote_id?` | builtin ⇔ has `template_object_key` and no `ledger_entry_id`; `ledger_entry_id` unique (one purchase, one item); zone in the same space; **`stored_at` has a value ⇔ `tx`, `ty` null** (item in the xóm storage), builtin items cannot be stored, stored items belong to no zone | api |
| `user_items` | Wearables the user owns | `user_id`, `item_key`, `ledger_entry_id?` | unique `(user_id, item_key)`; the item being worn is in `users.look` | api |

A `whiteboard` `SpaceItem` shows one `BoardPage` at a time through `space_items.board_page_id` (null until someone opens the Board or picks a page). The doc name is `space/{spaceId}/board/{boardPageId}`; a page is not tied to a Board (see `board_pages` and `_decisions.md`, "Whiteboard pages per xóm").

### Private radio tracks

| Table | Purpose | Main columns | Writer |
|---|---|---|---|
| `radio_tracks` | Private uploads and owned disc entries per xóm | `id`, `space_id`, `title`, `object_key`, `mime_type`, `size_bytes`, `duration_ms` (null until verified), `position` (positive, set only on verified tracks that are not deleted, unique per xóm and checked at commit), `uploaded_by`, `created_at`, `deleted_at`, `disc_id` (references the same xóm’s unlock, unique while active, with null uploader and file fields) | api; worker cleanup per §3 |

A track becomes visible to listeners only after server verification at complete; deleted tracks are hidden. Only the verified duration is persisted. The 20-upload limit applies per xóm, not per placed radio, and cabinet quota does not apply. The bundled track is not stored in this table.

### Premium radio discs

| Table | Purpose | Important columns/constraints | Writer |
|---|---|---|---|
| `radio_discs` | Curated catalog | `title`, `artist`, `price` (1–500 Xu), `duration_ms` (10000–900000, required for playlist addition), `preview_duration_ms` (1–20000), `rights_reference` (nonblank), `on_sale` (default false) | api (seed only, no write API) |
| `radio_disc_unlocks` | Permanent xóm ownership | `space_id`, `disc_id`, `ledger_entry_id`; unique `(space_id, disc_id)` and unique ledger entry | api |

The private media objects are `radio-discs/{discId}/preview.mp3` and `radio-discs/{discId}/full.mp3`. The corresponding `preview.m4a` and `full.m4a` are optional AAC versions at 160 kbps. Provision and verify all published objects and the license before switching `on_sale` on. Store the clipped excerpt as its own object, not a byte range of the full file. There is no public catalog write API and no paid seed track. The fund debit and unlock are committed together through the economy service.

### Economy

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `wallets` | Balance by owner and currency | `owner_kind`, `user_id?`/`space_id?`, `currency`, `balance`, `lifetime_earned`, `pending_space_levels?` | `CHECK (balance >= 0)`; `owner_kind` matches exactly one owner column; unique `(user_id, currency)`, `(space_id, currency)`. `lifetime_earned` of a space's Xu wallet sums `fund_share` and `fund_contribution` and decides the **xóm level**. `pending_space_levels` records unpublished increases in order under the fund wallet lock. Worker removes the acknowledged head | api + worker (§3) |
| `wallet_changes` | Pending publication of `wallet.changed` for personal Xu contributions to the fund | `ledger_entry_id` | One row per debit or credit, referencing its ledger entry with cascade on deletion. API inserts both rows with the contribution and removes each after Redis acknowledgement | api |
| `item_purchase_publications` | Pending purchase notifications | `ledger_entry_id`, `buyer_id` | One row per committed SpaceItem debit. The buyer ID records who bought the item until both events are acknowledged. The ledger reference cascades on deletion. Older contribution publishers only read `wallet_changes`. | api |
| `ledger_entries` | Append-only ledger | `wallet_id`, `delta ≠ 0`, `balance_after ≥ 0`, `reason` (`ledger_reason`), `idempotency_key`, `ref_kind`/`ref_id`, `actor_id` | `idempotency_key` **unique**; a trigger blocks every `UPDATE` (if wrong, write a reversing entry). A wallet's `balance` always equals the sum of `delta` (function `findUnbalancedWallets` to check) | api + worker (§3) |
| `reward_examinations` | Examined zero-Xu rewards | `idempotency_key`, `created_at` | One row per event-derived reward identity. A zero decision persists independently of the Redis counters and has no ledger entry. | worker |
| `votes` | Votes for buying large items from the fund | `item_key`, `price` (fixed at creation), `reason`, `eligible_ids` (the voters, fixed at opening), `status` (`open`·`passed`·`rejected`·`expired`·`cancelled`, proposed), `required_yes` (more than half of the eligible list, fixed at opening: yes votes to pass early; the deadline minimum is `min(3, required_yes)`, 02-domain §3.9), `closes_at`, `decided_at`, `space_item_id?` | at most one `open` vote per `(space, item)`; `decided_at` present ⇔ decided | api |
| `vote_ballots` | Ballots | PK `(vote_id, user_id)`, `approve` | one ballot per person, editable until closed | api |

Idempotency keys: purchases and contributions use the `Idempotency-Key` sent by the client, stored in the ledger as `{operationId}:{userId}:{key}` (05 §5); rewards use a key derived from the BusEvent (`focus:{focusSessionId}`, `gathering:{gatheringId}:{userId}`…), each entry adding the suffix `:user`, `:fund`, `:xp`. A purchase after a passed vote uses `vote:{voteId}`.

### Activity

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `focus_sessions` | Focus sessions | `user_id`, `space_id`, `zone_id?`, `rhythm`, `rhythm_segments`, `started_at`, `last_seen_at`, `last_confirmed_at`, `ended_at`, `ended_bus_pending`, `end_reason`, `focused_seconds`, `camera_focus_seconds?` | at most **one open session per user**; `ended_at` present ⇔ `end_reason` present; `ended_bus_pending` is set with closure and cleared only after `focus.ended` is published | world |
| `zone_visits` | One stay in a zone | `space_id`, `zone_id`, `user_id`, `entered_at`, `last_seen_at`, `left_at`, `left_bus_pending` | at most one open visit per `(user, space)`; indexes `(zone_id, entered_at)`, `(user_id, entered_at DESC)`. World sets `left_bus_pending` with the exit and clears it after publishing `zone.left` using the visit ID. | world |
| `gathering_checks` | Retryable gathering closure checks | `zone_visit_id`, `due_at`, `completed_at`, `attempts` | One check per closed visit. The worker stops admitting new rewards at five days from `zone_visits.left_at`. It finishes rewards with a retained receipt or committed ledger entries before completing the check, and logs any remaining expired work. On failure, including the initial read, the next attempt waits 5 seconds, doubling after each failure up to 5 minutes. When PostgreSQL cannot persist retries, the recovery poll applies the same backoff until it can run again. | worker |
| `gatherings` | Gatherings | `zone_id`, `started_at`, `ended_at`, `peak_members ≥ 3` | at most one open gathering per zone | worker |
| `gathering_members` | Who was present in a gathering | PK `(gathering_id, user_id)`, `joined_at`, `left_at`, `present_seconds` | | worker |
| `thanks` | Thanks | `from_user_id`, `to_user_id`, `space_id?`, `file_id?`, `note` | no thanking yourself | world (`thanks:send`; world knows who was in the same zone in the last 5 minutes) |
| `streaks` | Streaks | `user_id`, `current`, `best`, `last_day` date, `freezes_left` | one row per user; `best ≥ current` | worker |
| `quests` | Quests (defined in code by `quest_key`) | `scope` (`user`/`space`), `kind` (`weekly`/`build`), `space_id?`/`user_id?`, `area_key?`, `goal` jsonb `{metric: target}`, `reward_coins`, `starts_at`, `ends_at`, `completed_at` | `scope` matches the owner column; `kind = build` ⇔ has `area_key` and `scope = space`; one construction project per `(space, area)` | worker |
| `quest_progress` | Progress | PK `(quest_id, metric)`, `value` | `metric` `snake_case` | worker |
| `quest_participants` | Participants of a `space` quest (contributed progress > 0 in the period); the reward is shared only among them | PK `(quest_id, user_id)`, `first_contributed_at` | append-only (proposed) | worker |
| `trees` | Trees in the garden | `space_id`, `user_id`, `focus_session_id` unique, `species`, `state`, `tx/ty?`, `grown_at` | one tree per session | worker |
| `guestbook_entries` | Guestbook | `space_id`, `author_id`, `body` ≤ 500 | | api |

World updates `zone_visits.last_seen_at` of open visits in batches, at most once every 30 seconds. When world restarts: it closes every still-open `zone_visits`/`focus_sessions` of the space it is responsible for (`left_at` = `last_seen_at`, not smaller than `entered_at`; `ended_at` = the last time the connection was seen, `end_reason = 'disconnected'`) before accepting new connections.

World also records `focus_sessions.last_seen_at` for connected sessions. Each entry of `rhythm_segments` records the rhythm, the cycle anchor, and when that rhythm began applying to the session, in epoch milliseconds for the timestamps. Recovery counts work across the segments up to the last-seen time and emits `focus.ended`. Rows from before these fields existed may use `updated_at` and the recorded rhythm anchored at the session start.

On startup, world republishes every closed `focus_sessions` row with `ended_bus_pending = true`. The `focus.ended` BusEvent ID is the session ID, so a lost publish response can be retried without a second reward.

### Calendar

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `meetups` | Events | `zone_id?`, `host_id`, `title`, `kind`, `visibility` (`members`·`invited`), `starts_at`, `ends_at`, `rrule?`, `timezone`, `series_starts_at?`, `series_ends_at?`, `exceptions` jsonb, `reserve_zone`, `time_set_at?`, `notes_doc_name?`, `cancelled_at` | `ends_at > starts_at`; reserving a zone needs `zone_id`; `exceptions` is an array of `MeetupException`, empty unless `rrule` is set; an edit of the whole series saves each started occurrence (the one of a started one-off that begins to repeat included) as a full `kept` entry and marks a new past date `skipped`; `series_starts_at` and `series_ends_at` bound every occurrence, moved ones included; indexes `(space_id, starts_at)`, `(zone_id, starts_at)` | api |
| `meetup_rsvps` | Answers (for the whole repeating series, exceptions included) | PK `(meetup_id, user_id)`, `answer?`, `invited` | `invited` event: the invite list is the rows with `invited = true`, `answer` null until answered (proposed) | api |
| `meetup_attendance` | Real attendance per occurrence | PK `(meetup_id, occurrence_starts_at, user_id)`, `first_entered_at`, `present_seconds`, `on_time` | computed from `zone_visits` | worker |
| `calendar_feeds` | Personal `.ics` link (F-CAL-07) | `user_id`, `token_hash` (SHA-256), `revoked_at?` | `token_hash` unique; one active row per user; a revoked row stays so the old link answers 410 | api |

Preventing overlapping zone reservations is done in api; an `EXCLUDE` constraint needs the `btree_gist` extension, left for later.

### Moderation, push notifications

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `reports` | Violation reports | `reporter_id`, `space_id?`, `target_kind`, `target_id`, `reason`, `note?`, `state`, `resolved_by?`, `resolved_at?` | unique `(reporter_id, target_kind, target_id)` (one person reports once); `state <> 'open'` ⇔ has `resolved_at` | api |
| `space_bans` | People banned from a xóm | PK `(space_id, user_id)`, `banned_by`, `reason?`, `created_at` | a banned person cannot come back with an invite link | api |
| `push_subscriptions` | Web Push subscription of each browser | `user_id`, `endpoint` unique, `p256dh`, `auth`, `created_at`, `last_used_at?` | a subscription returning 404 or 410 is deleted by worker through `deleteExpiredPushSubscription` in `packages/services`; worker only deletes expired rows and never inserts or updates | api; worker DELETE of expired rows only |

### Collaboration

| Table | Purpose | Main columns | Constraints | Writes |
|---|---|---|---|---|
| `collab_docs` | Yjs snapshots | PK `name` = `space/{spaceId}/{kind}/{collabDocId}`, `space_id`, `kind`, `yjs_state` bytea, `text_preview`, `updated_at` | `name` must match `space_id` and `kind` (CHECK regex). Adds `space_id`, `created_at` compared with `_decisions.md` (proposed) to delete by space | collab |
| `board_pages` | The saved pages of the whiteboards of a xóm | `id` (the `boardPageId` of the doc name), `space_id` (`ON DELETE CASCADE`), `name` (1–60 chars), `created_by?` (`ON DELETE SET NULL`), `created_at`, `updated_at` | At most 30 per xóm. The drawing itself stays in `collab_docs` (`kind` `board`, `name` = `space/{spaceId}/board/{id}`). `space_items.board_page_id` references a page of the same space, and is unique: **a page is on at most one Board**. A page with no Board is simply "not shown", it is kept. Migration: every existing board doc (name `space/{spaceId}/board/{spaceItemId}`) becomes a page with `id` = that `spaceItemId`, so no doc is renamed or copied | api |
| `whiteboard_libraries` | The Excalidraw Library shared by a whole xóm (the shapes members can reuse on every whiteboard) | PK `space_id` (`ON DELETE CASCADE`), `items` jsonb array of `LibraryItem`, `version` integer default 0, `updated_by?` (`ON DELETE SET NULL`), `updated_at` | One row per xóm, created on the first save. `version` is the compare-and-set counter of `PUT /spaces/:spaceId/whiteboard-library`: the first save is an `INSERT` at 1, later ones `UPDATE ... WHERE version = $base`; a missing row reads as version 0 (migration `0019_whiteboard_library`) | api |
| `collab_reward_updates` | Timestamped Yjs update evidence for contribution rewards | `id`, `collab_doc_name`, `space_id`, `zone_id`, `user_id`, `updated_at`, `bus_event_id`, `published_at` | Saves with the Yjs snapshot. An unpublished batch can be retried using its original BusEvent ID. The worker reads evidence by zone and gathering interval. | collab |
| `files` | Uploaded documents | `space_id`, `folder?`, `name`, `object_key` unique, `size_bytes`, `mime`, `sha256?`, `source`, `uploaded_by`, `completed_at`, `deleted_at`, `deleted_by` | Every file is in the space's document cabinet. The row is created when the PUT URL is issued (`completed_at` null = uploading), completed when api has checked the real size | api; worker DELETE of expired rows only (§6) |
| `file_opens` | Each person's first opening | PK `(file_id, user_id)`, `first_opened_at` | counts "3 other people opened it" without duplicates | api |
| `recordings` | Recordings of a zone by a recorder (F-MED-11) | `space_id`, `zone_id`, `space_item_id`, `started_by?`, `status` (`pending`/`recording`/`processing`/`ready`/`failed`/`cancelled`), `egress_id?` unique, `object_key` unique, `size_bytes?`, `duration_ms?` (≤ 2 hours), `started_at?`, `ended_at?`, `end_reason?`, `deleted_at?` | `zone_id` and `space_item_id` belong to the same space (composite FKs); at most one `pending` or `recording` row per recorder (partial unique index); `ready` needs `ended_at`, `size_bytes`, `duration_ms`; listing reads `(space_id, ended_at desc)` of `processing`, `ready` and started `failed`, not deleted rows | world; api sets only `deleted_at`; worker DELETE of expired rows only (§3) |
| `chat_messages` | Chat messages | `channel`, `space_id?`, `zone_id?`, `dm_user_low?`, `dm_user_high?`, `author_id`, `body`, `mentions` (`uuid[]`, non-null, default empty), `mention_all` (boolean, non-null, default false), `edited_at`, `deleted_at` | `space`: only `space_id`; `zone`: `space_id` + `zone_id` (same space); `dm`: `dm_user_low < dm_user_high`, no space, the author is one of the two, `mentions` is empty and `mention_all` is false. World stores only server-validated mention IDs, at most 10 without duplicates; only Owner/Admin may set `mention_all` in space or zone channels. Empty `body` requires a verified attachment. A partial index for each channel `(…, created_at DESC, id DESC)` | world |
| `chat_message_files` | Ordered cabinet files attached to space messages | PK `(chat_message_id, position)`, `file_id` references `files` with `ON DELETE CASCADE` | Positions 0–4; the list is ordered by position and is written with its accepted `chat_messages` row | world |
| `chat_images` | Verified private Room/DM upload metadata outside the cabinet | Uploader, intended room or DM peer, private R2 key, MIME, size, verification and creation time | Only verified images can be bound. No file-open entry. | api creates/verifies; worker cleanup |
| `chat_message_images` | Ordered bindings of private images to an accepted message and its send-time audience | PK `(chat_message_id, position)`, unique `chat_image_id`, World-derived audience | Positions 0–4; one message may have up to five images and one image can belong to only one accepted message. Write each binding atomically with the accepted message. | world creates; worker cleanup |

DMs are not tied to a space (proposed): you can message from a profile as well as inside a xóm, the history is in one shared place.

Capacity limits (1 GB/space, 25 MB/file) are checked in api by the rules in `packages/core`, not placed in the DB because they change with the xóm level.

## 3. Who writes: exceptions and rules

| Case | Rule |
|---|---|
| `wallets`, `ledger_entries` | API debits purchases and upgrades and writes both sides of fund contributions. Worker credits rewards. Both go only through the functions in `packages/services/economy` (template: `packages/db/src/queries/economy.ts`): one transaction; `SELECT … FOR UPDATE` on every related wallet **in ascending `id` order** (avoids deadlock); check `idempotency_key` **after** locking (a duplicate request waits for the lock then sees the first result, returns `replayed: true`); write the ledger and the balance in the same transaction. Both sources of fund credits also append any level increase to `pending_space_levels` in that transaction. Only worker clears the acknowledged head. The unique index and `CHECK (balance >= 0)` are the last line of defence. |
| `idempotency_keys` | api inserts and updates the response; worker only deletes rows whose `created_at` is older than 24 hours. Both call the single service `packages/services/src/shared/idempotency.ts`. |
| `files` | api inserts, completes, soft-deletes and restores; worker only deletes rows soft-deleted more than 30 days ago and uploads not completed within 24 hours, through `packages/services/src/files/file-cleanup.ts`, after deleting their objects. |
| `radio_tracks` | api creates, validates, orders and soft-deletes uploads; api also adds and removes disc entries. After 30 days worker purges deleted rows and private objects only, preserving catalog audio. |
| `recordings` | world inserts and moves the status (consent, start, automatic stop after 2 hours (`time_limit`), and `ready`/`failed` from `recording.egress_ended`, including `ready` with `end_reason = limit_reached` when LiveKit stopped early with a playable file); api only sets `deleted_at` (`DELETE /recordings/:id`) and reads the row to publish `recording.egress_ended` from the LiveKit webhook; worker only deletes rows 30 days after `ended_at`, never-started terminal rows (`cancelled`, or `failed` before start, with `ended_at IS NULL`) whose `created_at` is older than 30 days, or rows once `deleted_at` is set, after deleting their object. |
| `notifications` | worker creates; api may only set `read_at` and delete on user request (proposed). |
| `space_items.state` | api owns the table; world may only update the `state` column (`item:set_state`). |
| `connection_tokens.consumed_at` | api INSERTs; world only sets `consumed_at` when consuming the token (function `verifyConnectionToken`). |
| `items` | Only the seed script (`bun run --filter @xom/db seed`) run at the release step; there is no write endpoint. |
| Child rows when deleting a space/user | `ON DELETE CASCADE` is done by the DB and does not count as another app writing. |

## 4. Use cases writing wallets and reading the feed (`packages/services/src/economy`, `packages/services/src/social`)

| Function | What it does |
|---|---|
| `purchaseSpaceItem(db, { spaceId, itemKey, buyerId, idempotencyKey, placement?: { tx, ty, dir?, zoneId? } })` | Lock the fund wallet → check the key → subtract the price → write the ledger (`purchase`) → create `space_items` with `ledger_entry_id`; without `placement` the item goes into the xóm storage (`stored_at = now()`). Not enough money: `InsufficientFundsError`. |
| `grantReward(db, { userId, spaceId, reason, coins, xp, idempotencyKey })` | The fund share per `fundShare` (02 §3.4: 20%, rounding half up) into the fund (`fund_share`), the rest to the user, XP to the user; one transaction. Caps and diminishing returns are computed beforehand in `packages/core/rules`. |
| `adjustWallet` | Manual adjustment (`adjustment`), same locking rules. |
| `feedPage(db, userId, { cursor, limit })` | Your posts + people you follow + spaces you follow, keyset `(created_at, id) < cursor`, fetches 1 extra row to know whether there is another page. Opaque cursor (base64url). |
| `findUnbalancedWallets` | Reconciles `balance` with the ledger sum; runs nightly in worker (proposed). |

## 5. Redis

Redis only holds things that **can be lost** or rebuilt; the truth is in Postgres. Temporary state (room lock, requests to enter, shared rhythm, presence) **has no table**.

| Key | Type | Content | TTL | Writes |
|---|---|---|---|---|
| `presence:{spaceId}` | hash | `userId` → JSON `{state, activity?, zoneId?, connectedAt}` | refreshed every 30 s, `EXPIRE` 90 s; world deletes the field on disconnect | world |
| `feed:{userId}` | list | ids of the posts of the feed's first page, newest first, keeps 200 (`LTRIM`) | 10 minutes; deleted when that person follows/unfollows | api |
| `cap:{userId}:{yyyymmdd}:{reason}` | string (number) | counts times/Xu rewarded in the day by reason (day in the user's time zone) | 48 hours | worker |
| `cap:{userId}:{yyyymmdd}:coins` | string (number) | Shared daily Xu cap across all reasons that count toward it (day in the user's time zone) | 48 hours | worker |
| `cap:{userId}:{yyyymmdd}:{reason}:retained` | string (number) | Daily counter mirror for activity delivered after the primary counter expires. Updated atomically with the primary. | 8 days | worker |
| `cap:{userId}:{yyyymmdd}:coins:retained` | string (number) | Shared daily Xu counter mirror for activity delivered after the primary counter expires. Updated atomically with the primary. | 8 days | worker |
| `cap:{userId}:{yyyyww}:{reason}` | string (number) | weekly caps (shared files 3/week, hosting events 2/week) (proposed) | 8 days | worker |
| `cap:{idempotencyKey}:receipt` | string (number) | Capped reward amount, including zero. Stored atomically with the cap counters so redelivery resumes the same decision. For gathering and linked whiteboard rewards, reservation expires five days after the gathering ends or at the exit check's deadline, whichever comes first. Redis checks the supplied deadline in the same script. A retained receipt can still be read and settled after the deadline without changing the cap counters. | 8 days, covering BusEvent retention | worker |
| `ratelimit:{scope}:{key}` | string (number) | counts requests in fixed windows, for example `ratelimit:ip:{ip}:auth`, `ratelimit:user:{userId}:chat` | equals the window length | the app receiving the request |
| `rhythm:{zoneId}` | hash | `rhythm`, `startedAt` (epoch ms), `startedBy` | expires when the zone is empty + 10 minutes, or when turned off | world |
| `zonelock:{zoneId}` | hash | `lockedBy`, `lockedAt`; unlocks when the last person leaves the zone (proposed key name) | no TTL; world deletes; sweep cleanup when world starts | world |
| `knock:{zoneId}:{userId}` | string | JSON `{knockId, t}` of one request to enter (proposed key name) | 60 s (expiry = `expired`) | world |
| `zonepass:{zoneId}:{userId}` | string | accepted into a locked zone (proposed) | deleted on leaving the zone; fallback TTL 12 hours | world |
| `bus:activity` | stream | `BusEvent` between services; consumer group `worker` | retained by age of 7 days (`XADD … MINID ~`), safety ceiling 500,000 entries (`XTRIM MAXLEN ~`, warn when the ceiling is hit) | api, world, collab, worker |
| `bus:activity:dead` | stream | events still failing after 5 deliveries (original fields + `error`, `deliveries`, `failedAt`); see `04-realtime.md` §13 | its own entry count limit (`XADD … MAXLEN ~`, default 5000) | EventBus adapter (the consumer processing) |
| `bus:activity:published:{busEventId}` | string | Opt-in publication deduplication. The marker and stream append are atomic. | stream retention (7 days by default) | EventBus adapter |
| `bull:*` | (BullMQ) | internal jobs of worker | managed by BullMQ itself | worker |

World consumes `wallet.changed` and `space.level_changed` from the EventBus and forwards them over WebSocket. Pub/sub for realtime notifications uses channels `pubsub:user:{userId}` and `pubsub:space:{spaceId}` (proposed). If Redis loses data: presence rebuilds itself when clients reconnect; room locks and shared rhythms are lost (acceptable); reward caps are lost ⇒ worker may over-reward that day, `idempotency_key` still blocks duplicate rewards.

## 6. R2

One bucket per environment (`xom-staging`, `xom-prod`), served through `files.xom.app` with short-lived signed URLs after api checks permission. Object keys: lowercase, no diacritics, never containing the file's original name (the original name is in `files.name`).

| Kind | Object key | Notes |
|---|---|---|
| User profile photo | `users/{userId}/photo/{uuidv7}.webp` (or `.jpg`) | `users.photo_key` points to it; a new photo = a new key (can be cached forever). The browser crops to a 512×512 square and exports WebP; a browser that cannot export WebP exports JPEG with a key ending in `.jpg`. The key extension must match the object's `Content-Type` |
| Xóm photo | `spaces/{spaceId}/photo/{uuidv7}.webp` (or `.jpg`) | `spaces.photo_key`. Same rule as the user profile photo: WebP or JPEG up to 2 MB, and the key extension must match the object's `Content-Type` (owner decision 14/12/2026, see `_decisions.md`) |
| Cabinet file | `spaces/{spaceId}/files/{fileId}` | no extension; `Content-Type` and `Content-Disposition` set when signing the URL |
| Photos in posts | `users/{userId}/posts/{uuidv7}.webp` (or `.jpg`) | in `posts.media`. Read only after the post's audience check (`GET /photos/*key`, owner decision 23/12/2026) |
| Template map | `templates/{templateKey}/v{version}/map.json` + tileset | static, generated from the repo at deploy |
| Private radio track | `spaces/{spaceId}/radio/{uuidv7}.{mp3|m4a}` | Private R2; five-minute signed PUT, one-hour signed playback after membership check |
| Recordings (recorder, P2) | `spaces/{spaceId}/recordings/{uuidv7}.mp4` | |
| Recap share card | `users/{userId}/cards/{postId}.png` | can be rebuilt, lifecycle 90 days (proposed) |

Lifecycle:

- Soft-deleted files (`files.deleted_at`): hidden immediately; a worker job deletes the R2 object and hard-deletes the row after **30 days**.
- `files` with `completed_at` null for more than 24 hours (abandoned upload): a job deletes the object and the row.
- Recordings (`recordings`): a worker job deletes the object and the row 30 days after `ended_at`, when never-started terminal rows (`cancelled`, or `failed` before start, with `ended_at IS NULL`) have a `created_at` older than 30 days, or soon after an owner/admin deletes it (`deleted_at`).
- Old profile photos: deleted when the photo changes (after the DB write succeeds).

## 7. Migrations and seed

| Rule | Content |
|---|---|
| Generating | Edit `packages/db/src/schema/*.ts` → `bun run --filter @xom/db generate` (= `drizzle-kit generate`) → read the generated SQL → commit in the same PR. SQL that Drizzle cannot declare (functions, triggers) is written in a `--custom` migration. CI runs `generate` and fails if uncommitted changes remain (proposed). |
| Applying | `bun packages/db/src/migrate.ts` (the `drizzle-orm/bun-sql` migrator, wrapped in `pg_advisory_lock`) at the release step on Railway, before the new app receives traffic. Do not use `drizzle-kit migrate`/`push`. |
| Startup | Railway runs migrations in the API pre-deploy step. Worker and World read Drizzle's committed migration history and wait for the latest migration shipped with their own image before starting consumers, jobs, or listeners. The history can contain newer entries during a rolling deployment. |
| Append only | A migration that has reached staging is not edited. Add tables, columns (nullable or with a default), indexes (`CONCURRENTLY` for large tables, separate migration), enum values (`ALTER TYPE … ADD VALUE`: the new value cannot be used in the same transaction, so split the migration). |
| Multi-step change/removal | Renaming or retyping a column: (1) add the new column, the app writes both; (2) backfill; (3) the app reads the new column; (4) a later release removes the old column. Removing a column/table: stop using it in one release, remove it in the next. Dropping an enum value: create a new type then change the column, do not remove directly. |
| Seed | `items` is seeded from the code catalog on every deploy (upsert, items no longer in code get `retired_at`). Local sample data (users, sample spaces) is in the app's own script, not run on staging/production. |
| Tests | Tests that touch the DB use their own database (`xom_contract_test` of `packages/db`, recreated every run), not the dev DB. |

## 8. Backups, data deletion, data retention

**Backups**: production Postgres is backed up daily, 7 copies kept (PRD v1); try restoring into staging every month (proposed). Redis is not backed up. R2 is not backed up separately; soft-deleted files remain for 30 days.

**Account deletion** (PRD v1: "Users can delete their account and all their data"), proposed:

1. The user requests → `users.deletion_requested_at = now()`, revoke all `refresh_tokens`, hide the profile. Signing in again within **14 days** cancels the request (`02-domain.md` §5).
2. When it expires, worker (a job) runs one transaction:
   - hard delete: `auth_identities`, `refresh_tokens`, `user_settings`, `follows` (both directions), `posts`, `comments`, `reactions`, `notifications`, `user_items`, the user's wallets (the ledger of those wallets is deleted by cascade: the only exception to the append-only ledger), `focus_sessions`, `zone_visits`, `trees`, `streaks`, personal `quest_progress`/`quests`, `meetup_rsvps`, `meetup_attendance`, `calendar_feeds`, `file_opens`, `thanks`, the user's `chat_messages`, `guestbook_entries`, `space_members`;
   - files the user uploaded: soft delete (enter the 30-day cycle);
   - xóm where the user is owner: transfer ownership to the longest-standing admin, or if none to the longest-standing member; if nobody is left, delete the space;
   - keep: `ledger_entries` rows of the **xóm fund** (`actor_id` unchanged, pointing to the tombstone; the trigger blocks ledger `UPDATE` so it is not set to null), `space_items.placed_by` → null;
   - `users` becomes a tombstone: `email`, `photo_key`, `bio` = null, `handle = 'deleted_' || left(id::text, 8)`, `display_name = 'Người dùng đã xoá'`, `deleted_at = now()`. The row is kept so foreign keys of shared data (hosted meetups, votes) do not break.
3. The profile photo on R2 is deleted immediately at step 2.

**Space deletion**: the owner requests → `spaces.deleted_at`; after 30 days hard-delete the `spaces` row (cascading all child tables, including the fund wallet and fund ledger) and the objects under `spaces/{spaceId}/` on R2 (proposed).

**How long data is kept** (proposed):

| Data | Kept |
|---|---|
| `chat_messages` of zone, space channels | 180 days (the UI only shows 24 hours / 50 messages on entering a zone) |
| `chat_messages` DM | until one of the two deletes their account |
| Private Room `ChatImage` | 180 days from the parent message, without extending access to room history |
| Private DM `ChatImage` | Until either participant deletes their account, subject to earlier message deletion |
| Private image on a deleted message | Stop signing immediately; physically remove the object after 30 days. Keep enough cleanup metadata if the parent row is purged first. |
| `zone_visits` | 400 days (enough for Xóm Wrapped over a whole year), then deleted; aggregate data is in `gatherings`, `meetup_attendance` |
| `notifications` | 90 days |
| expired/revoked `refresh_tokens` | deleted after 30 days |
| expired or used `login_tokens`, `connection_tokens` | deleted after 1 day |
| `idempotency_keys` | worker deletes rows older than 24 hours (`created_at`); it sweeps hourly, so a row can live for almost 25 hours |
| `reward_examinations` | Worker deletes rows older than 30 days (`created_at`) in hourly batches. This covers the ordinary BusEvent replay window. |
| `gathering_checks` | Worker deletes terminal rows older than 30 days (`completed_at`) in hourly batches. Pending checks stay available to recover admitted rewards. |
| `collab_reward_updates` | Collab deletes published rows older than 30 days (`published_at`) in hourly batches. Unpublished rows stay available for retry. |
| `recordings` | 30 days after `ended_at`, or when never-started terminal rows (`cancelled`, or `failed` before start, with `ended_at IS NULL`) have a `created_at` older than 30 days (F-MED-11), then the worker deletes the object and the row |
| `ledger_entries`, `wallets` | forever (unless the account/space is deleted) |
| Soft-deleted content (posts, comments, files…) | hard-deleted after 30 days |

## 9. Proposed additions to glossary / enums

| Name | Values | Currently used in |
|---|---|---|
| `AUTH_PROVIDERS` | `google`, `email` | `auth_identities.provider` (currently `text` + CHECK) |
| `VOTE_STATUSES` | `open`, `passed`, `rejected`, `expired`, `cancelled` | `votes.status` |
| `RECAP_SOURCES` | `gathering`, `meetup`, `focus_session` | `posts.recap_ref_kind` |
| Redis keys | `zonelock:{zoneId}`, `knock:{zoneId}:{userId}`, `zonepass:{zoneId}:{userId}`, `cap:{userId}:{yyyyww}:{reason}`, `pubsub:user:{userId}`, `pubsub:space:{spaceId}` | §5 |

When the enums above go into `packages/protocol/src/enums.ts`, change the columns to `pgEnum` with a new migration.

## 10. Contradictions and open items

- Decided (v0.2): `space_areas` → worker; `thanks` → world; `notifications.read_at` (api) and `space_items.state` (world) are column-level exceptions, recorded in `03` §5.
- The old document (`docs/index.html`) keys `wallets` by `(account_type, account_id)` and has a `version` column; here two FK columns + row locks are used, no `version` needed. The old ledger had `currency` on the row; here it is derived from the wallet.
- PRD v1 had password sign-in (argon2); `03` §4 only has Google + magic link, so there is no password column.
- **Left for later (noted 18/10/2026):** there is no table yet for **blocking users** (F-SOC-10, P1; rules in `02-domain.md` §5). When doing it: add table `user_blocks (blocker_id, blocked_id, created_at)` (written by api, PK per pair, no blocking yourself), then add two-way block conditions to `canReadPost`, DM, follow and suggestions.

## NPC interactions (#459)

The object store caches extracted document text on demand as private gzip JSON at `spaces/{spaceId}/files/{fileId}-librarian-cache.gz`. Recheck access before each read and reject cached content seven days after creation. Evict on trash or purge. Do not index document bodies in Postgres.

The chat service owns `npc_turns`, `npc_events` and `npc_memories`. Successful AI exchanges expire at the next local midnight in the effective space timezone (UTC fallback). Enforce 20 turns per member and 200 per space across all residents, with atomic reservations for at most two minutes. Ignore expired rows immediately and sweep every minute while enabled. A memory uses (space, member, NPC key, kind), an integer version and validated JSONB data. On first use, migrate legacy table_tennis v1 to game_stats.table_tennis in the same transaction. game_stats.quiz contains gamesPlayed, bestScore and totalCorrect for finished quizzes. Store only explicit preferences in personal_preferences and event_preferences. The table_tennis field stores the latest completed match ID for deduplication, both scores and cumulative player wins and losses across days. Only scores and totals enter model context. Membership deletion cascades to memories. `npc_events` holds the day's non-turn lines for a member: a finished table tennis result and the resident's canned reaction to it (kinds `table_tennis_result` and `npc_say`). Rows expire at the same next local midnight as turns, never count toward the turn limits and appear in the day's history in time order. The model sees a result as resident context and the reaction as the resident's own line.

## Change history

- 21/12/2026 — Split NPC roles, tools and private interaction state (#485).
- 15/12/2026 — Added NPC interactions (#459).
- 15/12/2026 — Added `npc_events` for match results and the resident's reaction in the day's NPC chat (`0040_npc_events`, approved by the project owner, see `_decisions.md`).

- v0.1 (17/10/2026): first version, 39 tables, migrations `0000_extensions`, `0001_init`, `0002_guards`.
- v0.2 (17/10/2026): added `reports`, `space_bans`, `push_subscriptions` (`0003_moderation`); `space_items` gets the xóm storage: `stored_at`, `tx`/`ty` nullable (`0004_item_storage`). 42 tables in total.
- v0.3 (18/10/2026): recap drafts are not stored (decided); at most one recap post per source (`0005_recap_unique`).
- v0.4 (18/10/2026): `posts.audience` (`post_audience`), constraint `posts_audience_shape`, `posts.space_id` changed to `ON DELETE CASCADE` (`0006_post_audience`, filling values for old posts).
- v0.5 (22/10/2026): added `idempotency_keys` for Idempotency-Key outside Xu operations (05 §5; approved by the project owner, see `_decisions.md`). The migration is done in the same PR as issue #50.
- v0.6 (22/10/2026): profile photos also accept a `.jpg` key when the browser cannot export WebP (§6; approved by the project owner, see `_decisions.md`).
- v0.7 (02/12/2026): `look_layer` reduced from eight values to `body`, `outfit`, `hair`; `users.look` not in the three-layer form becomes `{}`; old `wearable` items are marked `retired_at` and moved to the nearest new layer, no row is deleted (`0014_avatar_look_layers`; approved by the project owner, see `_decisions.md`).
- v0.8 (03/12/2026): the `zone_access` row is no longer "postponed": world already reads this table and sends the list to the client (no schema change; approved by the project owner, see `_decisions.md`).
- v0.9 (03/12/2026): account deletion waits 14 days instead of 7; the header no longer says to follow the code when the two diverge (approved by the project owner, see `_decisions.md`).
- v0.10 (07/12/2026): `zones` gains unique `(space_id, lower(name))` (`0015_zone_name_unique`, F-WLD-06).
- v0.11 (08/12/2026): worker may only delete `idempotency_keys` older than 24 hours; api keeps INSERT/UPDATE of responses (03 §5; see `_decisions.md`).
- v0.12 (08/12/2026): `spaces` gets `pending_timezone`, `timezone_effective_at` (both null or both set); `timezone` is nullable for now, until #128 has filled every xóm (`0016_space_join_policy_timezone`; approved by the project owner in the review of #126, see `_decisions.md`).
- v0.13 (10/12/2026): Xu operations also use `idempotency_keys`; the ledger key for a client-sent key becomes `{operationId}:{userId}:{key}` (05 §5; decided by the project owner, see `_decisions.md`).
- v0.14 (12/12/2026): added `whiteboard_libraries`, the whiteboard Library shared by a xóm, written by api (`0019_whiteboard_library`; decided by the project owner, see `_decisions.md`).
- v0.15 (12/12/2026): added `board_pages` and `space_items.board_page_id`, whiteboard pages saved per xóm (decided by the project owner, see `_decisions.md`; issue #297).
- v0.16 (12/12/2026): `chat_messages.mentions` stores the validated user IDs mentioned by a message (`0021_chat_mentions`; decided by the project owner, see `_decisions.md`).
- v0.17 (12/12/2026): `chat_messages.mention_all` stores whether the message mentions its full audience (`0022_chat_mention_all`; project owner requested, see `_decisions.md`).
- v0.18 (12/12/2026): added Phase A reward recovery records, retry and retention rules, and Redis reward keys (`0023_phase_a_reward_recovery`; see `_decisions.md`).
- v0.19 (12/12/2026): §3 and the `files` row name the worker's file cleanup as the only delete of `files` outside api (job requested in the #316 review; the project owner approved the files writer exception, see `_decisions.md`).
- v0.20 (12/12/2026): `recordings` for the recorder (F-MED-11) (`0024_recordings`): table, writers (world; api `deleted_at`; worker cleanup), 30-day retention (project owner approved, see `_decisions.md`).
- v0.21 (13/12/2026): recordings maximum duration changes from 12 hours to 2 hours (`0024_recordings`; project owner decided, see `_decisions.md`).
- v0.22 (13/12/2026): `focus_sessions.rhythm_segments` and `focus_sessions.last_seen_at` let a world restart count work across rhythm changes up to the last-seen time (`0025_focus_session_rhythm_history`), and `focus_sessions.ended_bus_pending` retains unpublished `focus.ended` events across a world restart (`0026_focus_ended_bus_pending`), implementing the existing reward delivery rule in §3 (see `_decisions.md`).
- v0.23 (13/12/2026): gathering checks back off on initial read failures and expire before Redis cap receipts (see `_decisions.md`).
- v0.24 (13/12/2026): private `radio_tracks`, R2 path and ownership rules (#322, approved by the project owner; schema migration ships with implementation).
- v0.25 (13/12/2026): Phase B adds API-owned `wallet_changes`, ordered `wallets.pending_space_levels` published by worker, and a reason-filtered fund total backfill (`0030_phase_b_fund`, project owner approved, see `_decisions.md`).
- v0.26 (13/12/2026): `radio_tracks.position` is unique per xóm, deferred to commit, and cleared on soft delete (`0031_radio_tracks`; project owner decided, see `_decisions.md`).
- v0.27 (14/12/2026): private Room and DM images follow their parent message audience, authorization and retention (owner decided in #434).
- v0.28 (14/12/2026): `recording_end_reason` gains `limit_reached` (`0033_recording_limit_reached`): a recording LiveKit ended early with `LIMIT_REACHED` and a playable MP4 is kept as `ready` (project owner decided on #340, see `_decisions.md`).
- v0.29 (14/12/2026): Worker and World wait for the latest migration shipped with their image before starting (project owner requested in #444, see `_decisions.md`).
- v0.30 (14/12/2026): `votes.required_yes` is the early-pass threshold; at the deadline a vote passes with more yes than no and at least `min(3, required_yes)` yes (no schema change; project owner decided, see `_decisions.md`).
- v0.31 (14/12/2026): one chat message can have up to five ordered image attachments; `chat_message_files` and `chat_message_images` preserve existing references at position 0 (`0036_chat_message_attachments`), and `chat.sent` moves to event version 2 (project owner approved, see `_decisions.md`).
- v0.32 (15/12/2026): link playlist entries to disc unlocks (0037).
- v0.33 (15/12/2026): `0038_backfill_meeting_b_recorder` gives existing `team_office` xóm the built-in recorder of meeting room B (project owner decided on #340, see `_decisions.md`).
- v0.34 (21/12/2026): `recording_end_reason` gains `requester_left` (`0041_recording_requester_left`): the requester left the zone before REC; `declined` and `expired` stay for older rows (project owner decided on #482, see `_decisions.md`).
- v0.35 (21/12/2026): the recordings listing index covers `processing`, `ready` and `failed` rows (`0042_recordings_listed_index` replaces `recordings_space_ready_idx` with `recordings_space_listed_idx`), so the list that now shows all three reads the same index (project owner decided on #482, see `_decisions.md`).
- v0.36 (26/12/2026): `meetups.exceptions` and `meetups.series_starts_at` store the changes made to one occurrence of a repeating event (`0044_meetup_exceptions`; F-CAL-02, project owner approved, see `_decisions.md`).
- v0.37 (26/12/2026): `meetups.time_set_at` records when the time of an event was last changed, so that the reminder recovery can tell a late reschedule from other edits (`0045_meetup_time_set_at`; F-CAL-04, review of #527).
- v0.38 (27/12/2026): `calendar_feeds` for the personal `.ics` link (`0046_calendar_feeds`, F-CAL-07; project owner confirmed 27/12/2026, see `_decisions.md`).
- v0.39 (27/12/2026): `0047_space_purchase_publications` adds API-owned pending publication for a `SpaceItem` purchase and its fund debit.
- v0.40 (27/12/2026): added `join_requests` from the approved #124 design (`0048_space_join_requests`): one pending per pair, constraints on the state and end time, written by api.
- v0.41 (27/12/2026): `votes.reason` and `votes.eligible_ids`, for the reason of 11 L6 and the fixed voter list of 02 §3.9.
- v0.41 (27/12/2026): `users` gains `affiliation`, `skills` and `handle_changed_at` for F-SOC-01; profile reads `streaks`, which remains worker-written (`0051_profile_fields`, project owner decided, see `_decisions.md`).
- v0.41 (27/12/2026): `users.guest_expires_at` records the absolute 24-hour lifetime of a guest account (`0049_guest_account_expiry`, F-ACC-02; project owner decided, see `_decisions.md`).
