# World use cases

Purpose: the database side of `apps/world`. The live state of avatars lives in the `SpaceSim` in memory; these modules read what the world needs at connection time, check tokens and membership, and write the facts the simulation produces (zone visits, chat, direct-message permission).

The world is the only writer of `zone_visits` and of the world-side rows of `chat_messages`, `thanks` and `focus_sessions` (`spec/03` §5).

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `connection-token.ts` | `issueConnectionToken`, `verifyConnectionToken`, `VerifiedConnection` | Issues (api side) and consumes (world side) the ConnectionToken for the WebSocket. |
| `members.ts` | `loadMemberProfile`, `loadZoneAccess`, `currentMembers`, `MemberProfile` | Reads a member's profile for `SpaceSim.join`, reads the `zone_access` of several users in one space, and re-checks membership. |
| `space-map.ts` | `loadSpaceMap`, `loadZoneSettings`, `SpaceMap` | Loads the map of a space and matches its zones with the `zones` table. |
| `facts.ts` | `writeFactBatch`, `QueuedFact` | Writes a batch of simulation facts in one transaction. Both entry and exit facts keep the same visit ID on retry. |
| `zone-visits.ts` | `openZoneVisit`, `touchOpenZoneVisits`, `closeZoneVisit`, `closeStaleZoneVisits`, `listPendingZoneLeftEvents`, `markZoneLeftEventsPublished` | Zone visits and pending `zone.left` BusEvents. |
| `focus-sessions.ts` | `openFocusSession`, `updateFocusRhythm`, `confirmFocusSession`, `closeFocusSession`, `touchOpenFocusSessions`, `closeStaleFocusSessions` | Persists the session's rhythm segments and last-seen time. Recovery and replacement return closed sessions so world can emit `focus.ended`. |
| `chat-messages.ts` | `loadZoneHistory`, `insertChatRows`, `ChatMessage`, `chatRow` | Chat rows and zone history. |
| `dm.ts` | `checkDm`, `DmVerdict` | Direct-message permission. |

## Connection tokens

- `issueConnectionToken` (api side) issues the token only to a member of the space; a non-member gets the error from `requireMember`.
- The token is random 256-bit. The database stores its SHA-256, it lives 30 seconds and is used once.
- Design reason: a stored row instead of a signed token with a JTI. Consumption must be one atomic UPDATE shared by every world process, and a signed token would still need this row for single use.
- `verifyConnectionToken` (world side) needs only `db` and `clock`. It consumes the token with one UPDATE that sets `consumedAt` (`WHERE consumed_at IS NULL AND expires_at > now`).
- Any of these gives `unauthenticated`, which closes the connection: a second use, expired, unknown, the user is no longer a member, or the user is banned (`space_bans`). Success returns `userId`, `spaceId` and the role at that moment.
- Membership is checked again at consume time, because `connection_tokens.space_id` has no foreign key.

## Members

- `loadZoneAccess` reads the `zone_access` rows of the given users in one space with one query (users without rows get an empty list); `loadMemberProfile` uses it, and the world uses it again when the BusEvent `zone.configured` says the access list changed.
- `loadMemberProfile` reads what `SpaceSim.join` needs: name, look, role, and the zones the member may enter. The `role` comes from the connection token just used. It returns `null` if the account no longer exists. A broken look falls back to the default look.
- Not yet done: the saved position. No table stores it yet (`spec/06`), so every join spawns at the default point.
- `currentMembers` returns the current roles of the given users who are still members and not banned. Anyone missing from the result was removed or banned since connecting. It is a safety net next to the `member.left` BusEvent: the world re-checks periodically every `MEMBERSHIP_RECHECK_MS`.

## Space map

- `loadSpaceMap` calls `templateMap(template_key)`. Today every template returns `TEST_MAP_DATA`, because there is no per-space map data yet (template, `maps:build`, `grid.json`, `spec/12`).
- Map zones are matched with the rows of `zones` through `zone_key = mapKey`. A matching row gives the real id, name and mode. A zone without a row keeps the sample id and is never written to the database.
- Every zone is `open`, also a row saved as `private` before: private zones are deferred (`spec/02` §2.2, project owner decision 23/10/2026).
- `SpaceMap` also lists the zone ids that exist in the `zones` table: only those can be written to `zone_visits` and chat.

## Facts

- `writeFactBatch` writes one batch in one transaction: chat messages first, then zone enter and leave events in order. `newId` gives an ID to each new visit.

## Zone visits

- `openZoneVisit` opens a visit at `at`. Before that it closes every open visit of the same user and space, because a user may have at most one open visit in a space.
- `touchOpenZoneVisits` sets `last_seen_at = at` on every open visit of the given spaces in ONE statement and returns the row count. It never moves `last_seen_at` backwards.
- `closeZoneVisit` closes the open visit of (user, space, zone) at `at`, never earlier than `entered_at`.
- `closeStaleZoneVisits` runs at startup: every visit still open from a world that crashed is closed with `left_at = GREATEST(entered_at, last_seen_at)`, the last time the world confirmed it. It returns how many rows it closed.
- Closing a visit sets `left_bus_pending` in the same write as `left_at`. `listPendingZoneLeftEvents` reads committed visits whose exit still needs publishing, using the stored visit ID as the BusEvent ID and the stored visit times. `markZoneLeftEventsPublished` clears the flag on visits confirmed by the EventBus.
- TODO(spec/06): the spec says "of the space this process is responsible for". Today there is one world process for all spaces, so every open visit is closed. This changes when the world splits spaces between processes.
- `closeStaleFocusSessions` runs at startup and closes any `focus_sessions` left open by a previous run with `end_reason = 'disconnected'`.

## Chat

- `chatRow` builds a `chat_messages` row. For a DM the pair of user ids is stored in order (low, high).
- Postgres orders uuids byte by byte, which is the same as the lexicographic order of lower-case hex.
- `insertChatRows` writes rows and skips duplicate ids.
- `loadZoneHistory` returns at most 50 messages of a zone from the last 24 hours, oldest first (`spec/04` §8). `SpaceSim` sends them as `chat:history` to a newcomer.

## Direct messages

- `checkDm` decides whether the sender may send a DM to the recipient, from the recipient's `UserSettings.privacy.dmFrom` (`spec/04` §9):
  - `shared_spaces` (default): sender and recipient share at least one space;
  - `everyone`: anyone;
  - `following`: the recipient follows the sender.
- Only the queries that the chosen value needs are run.
- Results (`DmVerdict`): `ok`; `forbidden` when the recipient's privacy setting blocks it; `not_found` when the recipient does not exist or was deleted.
- The rules themselves are in `@xom/core/rules`; this module only loads the facts.

## Testing

- `test/world/connection-token.test.ts`: issue, consume once, expiry, ban and removal between the two writes.
- `test/world/dm.test.ts`: the DM rules, including the direction of "following": the sender following the recipient does not count, only the recipient following the sender does.

- `thanks.ts`: authorizes shared-zone visits and optional files, serializes daily count checks across spaces, persists the thank and a pending bus publication. Retries return the same record.
