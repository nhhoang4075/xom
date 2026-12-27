# 04 · Realtime protocol (WebSocket)

> The source of truth is code: `packages/protocol/src/realtime/*` (zod schemas), `packages/protocol/src/codec.ts`, `packages/protocol/src/bus/index.ts`.
> Machine-readable version for other languages: `contracts/asyncapi.yaml` and `contracts/schemas/<Name>Message.json` (generated with `bun run contracts`).
> Names follow `00-glossary.md`. Numbers marked "(proposed)" are defaults, to be rebalanced after measuring with k6.

## 1. Overview

| Item | Convention |
|---|---|
| Connection | `wss://world.xom.app/ws?token=<connectionToken>`; one connection = one tab = one space |
| Frames | Only **binary** frames; each frame is exactly one MessagePack message. A text frame → close with code 1003 |
| Discrimination | Field `type` in the form `entity:verb` (discriminated union `ClientMessage` / `ServerMessage`) |
| Names | C→S: imperative verb (`chat:send`). S→C: past tense or a state noun (`chat:message`, `zone:entered`). There is a test for it |
| Coordinates | `x, y` world pixels (integers), `tx, ty` tile coordinates; 1 tile = 32 px |
| Time | `t` = epoch ms in server time. The client estimates the clock offset with `connection:ping`/`pong` |
| ID | UUIDv7 as a string; only `avatars:delta` uses `shortId` (0–65535) for compactness |
| Size | Client frames ≤ 4 KB (`MAX_CLIENT_FRAME_BYTES`, proposed). The server has no hard limit but the snapshot should be < 64 KB with 50 people |
| Version | `PROTOCOL_VERSION = 8` (§14) |
| The server decides | The client only sends intent. Positions, zones, permissions, Xu are all computed by the server |

Shared codec (`@xom/protocol/codec`):

| Function | Used by | Job |
|---|---|---|
| `decodeClientMessage(bytes)` | world | check size → MessagePack → zod. Returns `{ok, message}` or `{ok:false, reason, type?}` |
| `encodeServerMessage(msg, {validate})` | world | validate then encode; `validate:false` for `avatars:delta` on the hot path |
| `decodeServerMessage`, `encodeClientMessage` | web, world-view | the opposite direction |

## 2. Connection lifecycle

```
Web                          api                         world
 │ POST /v1/connection-tokens  │                             │
 │────────────────────────────►│ sign 1-time token, 30 s     │
 │◄────────────────────────────│ {connectionToken, worldUrl}│
 │ WS upgrade ?token=…         │                             │
 │──────────────────────────────────────────────────────────►│ check token BEFORE upgrading (401 if wrong)
 │ space:join {spaceId, protocolVersion}                     │
 │──────────────────────────────────────────────────────────►│ check version, permission, old position
 │◄──────────────────────────────────────────────────────────│ space:snapshot
 │◄──────────────────────────────────────────────────────────│ media:granted (space-{spaceId})
 │◄──────────────────────────────────────────────────────────│ avatars:delta every tick …
```

| Step | Rule |
|---|---|
| Authentication | The browser cannot set an `Authorization` header for WebSocket, so api issues a `connectionToken` (single use, lives 30 seconds, bound to `userId` + `spaceId`, proposed). World checks it in `fetch` before `server.upgrade`; if wrong it returns 401 and does not open the WebSocket |
| `space:join` | Must be the first message, within 10 seconds (proposed). `spaceId` must match the token. Another message before join → `message:rejected {code: not_joined}` |
| Wrong version | `protocolVersion` differs from the server → `message:rejected {code: protocol_mismatch}` + `connection:closing {reason: protocol_mismatch, retryable: false}`; the web shows "Có bản mới, tải lại trang" (A new version is available, reload the page) |
| Snapshot | Sent on join, on reconnect, on a far move ("Đi tới" (Go to) a person far away). The client discards all old state and unconfirmed `avatar:move` inputs |
| Multiple tabs | The same user opens a second tab into **the same space**: the old tab receives `connection:closing {reason: replaced, retryable: false}`. Different spaces keep both (proposed) |
| Ping | The client sends `connection:ping {clientT}` every 1 second (clock sync, §3); `clientT` is the client's monotonic time (`performance.now()`), the server only echoes it. The server answers `connection:pong` (fields in §3 "Clock sync"). No message received for 45 seconds → the server closes (`idle_timeout`). Bun `sendPings` stays on at the frame layer |
| Grace period | On an unintentional disconnection: world keeps the avatar (standing still, presence `away`), zone and pending request to enter for **30 seconds** (proposed), and the focus session for **2 minutes** (project owner decided 15/12/2026, see `_decisions.md`). Reconnected in time → the snapshot has `self.resumed = true` |
| Leaving on purpose | `space:leave` (or closing the tab with `beforeunload`) → skip the grace period, `avatar:left` immediately |
| Reconnecting | Exponential backoff + full jitter: wait a random 0..min(30 s, 500 ms × 2^n). Every reconnect requests a new `connectionToken`, sends `space:join`, receives a new snapshot. There is no "resume delta": the snapshot is always complete |
| Server closes | Always sends `connection:closing {reason, retryable, retryAfterMs?}` before the close frame (exception: a frame > 16 KB is closed immediately by the runtime with code 1009 to protect memory; frames of 4–16 KB still receive `message:rejected {code: payload_too_large}`). With `retryable: false` the client does not reconnect by itself |

`connection:closing.reason` (`CLOSE_REASONS`): `normal`, `protocol_mismatch`, `unauthenticated`, `replaced`, `removed` (removed from the xóm), `banned`, `space_deleted`, `server_restart` (reconnect after `retryAfterMs`), `idle_timeout`, `rate_limited`.

## 3. Tick, movement and delta

| Item | Value |
|---|---|
| Tick | 15 Hz, `TICK_MS` = 1000 / 15 ≈ 66.667 ms. Each tick has a sequence number `tick` that increases by exactly 1. Each tick the server steps **exactly one step** for each avatar |
| Tick scheduling | Drift compensation: tick number n runs at `start_time + n × TICK_MS` (computed from the start time, not from when the previous tick actually ran), scheduled with `max(0, due_time − now)`. More than 5 ticks late resets the start time, no catch-up burst |
| `avatar:move` | `{tick, dx, dy, dir?}` with `dx, dy ∈ {-1, 0, 1}`; `tick` is the server tick the input targets. The client sends every tick while walking, on the very tick it changes direction or stops, and 2 more ticks after stopping; **at most 20/second**. Coordinates are never sent |
| Input buffer | The server keeps each avatar's inputs by `tick`. At tick T: if there is an input labelled T it is applied (same label: take the later arrival), otherwise the old intent is kept; then step once. An input arriving when its label ≤ the processed tick is dropped and `late` += 1; a label > current tick + 16 is dropped (not counted in `late`) |
| Intent expiry | `INTENT_TTL_TICKS` = 4 (≈ 267 ms): an intent labelled u is still valid at tick T when `T − u ≤ 4`; past that the avatar stops (a network drop stops by itself) |
| Speed | Server constant, 5 tiles/second = 160 px/second (proposed; diagonals normalised), that is 160 / 15 px per tick. Collision, boundaries of locked/private zones, locked areas are all computed by `SpaceSim` (`packages/core/sim`) |
| Unstuck | `avatar:unstuck {clientMsgId}` asks the server to move the avatar to a free position selected from `Map.spawns`. A destination must be in the lobby, outside every zone, standable, unoccupied and outside any locked area; when multiple spawn positions exist, its tile differs from the current tile. The server clears buffered inputs and the active intent, then publishes the new position in the normal `avatars:delta`. If the avatar is in a zone, `SpaceSim` uses the same exit path as walking out, so `zone:left`, media revocation and the `zone.left` fact still happen. The request contains no coordinates. It is limited to once per 10 seconds per user; the message definition also limits each connection to 1/10 seconds. |
| Clock sync | Each pong gives one measurement `measured_offset = t + RTT/2 − client_time_at_receipt`, with `RTT = client_time_at_receipt − clientT`. The client takes the measurement with the smallest RTT among the 4 latest pongs; `offset += (measured_offset − offset) × 0.3` (assigned directly the first time). `estimated_server_time = client_time + offset`. `connection:pong` consists of `{clientT, t, tick, late, slackMs?}`: `tick` is the tick the server has just finished processing, `late` is the number of the connection's inputs dropped for lateness since join, `slackMs` is the minimum since the previous pong of `planned_run_time_of_labelled_tick − input_arrival_time` over applied inputs (empty if there was no input) |
| Tick marks | `tick_time(k) = tickPhase + k × TICK_MS`, where `tickPhase` is the moving average (factor 0.3) of `t − tick × TICK_MS` taken from `space:snapshot`, `avatars:delta` and `connection:pong` |
| Running ahead (`lead`) | The client runs tick k when `estimated_server_time ≥ tick_time(k) − lead × TICK_MS`, running at most 5 ticks per check (further off resets). `lead` starts at 3, within 1–12: +1 when `late` in a pong increases; −1 when the 10 latest pongs all have `slackMs` > 3 × `TICK_MS`; the measurement window is cleared after every change. The client does not send `avatar:move` before the first offset measurement |
| Prediction | The client runs the same step function of `SpaceSim` for its own avatar, one step per tick, and remembers sent inputs by `tick`. On receiving an `avatars:delta` containing its own avatar: drop history with `tick ≤ tick of the delta`, reset to the server position, replay the remaining ticks. An error < 32 px slides gradually to the new position (time constant 100 ms), ≥ 32 px snaps straight |
| Interpolation | Other people's avatars are drawn ~100 ms late, sliding between two updates |

### `avatars:delta` (aggregated format)

```ts
{ type: "avatars:delta", tick, t,
  avatars: [[shortId, x, y, elevation, state], …],          // only avatars that changed in the tick
  farAvatars?: [[shortId, qx, qy, elevation, state], …] }   // phase 2 only
```

| Field | Meaning |
|---|---|
| `shortId` | The short number assigned when an avatar enters the space (present in `Avatar.shortId` of the snapshot / `avatar:joined`). Reused only after `avatar:left` |
| `x, y` | Pixels, integers |
| `elevation` | The avatar's elevation (`12-world.md` §3.2), an integer, 0 = ground. Computed by the server only; a change of elevation alone also puts the avatar in the delta |
| `state` | bits 0–1 = direction index per `DIRS` (`down`=0, `left`=1, `right`=2, `up`=3); bit 2 = walking. Bit 3 reserved |
| `qx, qy` | Coordinates rounded to 1/4 tile: `qx = round(x / 8)` |

An avatar that stops appears once with the "walking" bit = 0, then is not sent any more. With 50 people, a full delta is < 600 bytes (tested).

### Phase 1 and phase 2 (LOD)

| | Phase 1 (default, up to ~100–150 people/space) | Phase 2 (> 150–200 people, or k6 over budget) |
|---|---|---|
| Publishing | One topic `space:{spaceId}`; at the end of the tick encode **once** then `server.publish` | Loop over each connection, assemble its own message, `ws.send` |
| Content | Every changed avatar in `avatars` | Inside the `camera:view` frame (+1 tile margin): `avatars` every tick. Outside the frame: `farAvatars` every 3 ticks (5 Hz), rounded to 1/4 tile |
| `camera:view` | The client still sends it but the server ignores it | `{tx, ty, tw, th, zoomLevel}` at most 4/second; sent on drag, zoom, window resize |
| Client | No code change: always handles both `avatars` and `farAvatars` if present | |

Audio and video always follow the avatar position, not the camera.

## 4. Ack, deduplication, ordering

| Rule | Detail |
|---|---|
| Messages that need an ack | Have a `clientMsgId` (string of 8–64 characters, a UUID generated by the client): `chat:send`, `zone:lock`, `zone:unlock`, `zone:knock`, `zone:answer`, `focus:start`, `focus:stop`, `rhythm:*`, `item:set_state`, `thanks:send`, `recorder:request`, `recorder:consent`, `recorder:stop` |
| Result | Success: `message:acked {clientMsgId, refId?}` (`refId` = ID of the record just created, for example `chatMessageId`). Failure: `message:rejected {clientMsgId, refType, code}` |
| Deduplication | World remembers each user's `clientMsgId` for 5 minutes (Redis, proposed). Resending the same id → returns the same old ack, does not redo. The client resends when there is no ack after 5 seconds or after reconnecting |
| No ack | `avatar:move` (confirmed by the `tick` of `avatars:delta`), `camera:view`, `presence:set`, `emote:send`, `map_ping:send`, `connection:ping`, `zone:cancel_knock`, `focus:confirm`, `media:renew` (the result is another message) |
| Ordering | Within one connection, the server processes in order of receipt and sends in order of emission. No ordering is guaranteed between connections; use `t` and `tick` to compare |
| Your own chat messages | The client shows them immediately in the "đang gửi" (sending) state, replaced by the `chat:message` (with the same `chatMessageId` = `refId`) on ack |

## 5. Errors

`message:rejected {clientMsgId?, refType, code, detail?, retryAfterMs?}`. `code` belongs to `ERROR_CODES` (shared with REST, see `05-api.md` §3). Codes often seen in realtime:

| `code` | When |
|---|---|
| `validation_failed` | Wrong schema (world fills `refType` if there is a `type`, otherwise `unknown`) |
| `payload_too_large` | Frame > 4 KB |
| `rate_limited` | Over §6, with `retryAfterMs` |
| `not_joined` | No `space:join` yet |
| `protocol_mismatch` | Wrong `PROTOCOL_VERSION` |
| `forbidden` | Not enough permission (for example a guest starting a shared rhythm if 02-domain forbids it) |
| `not_in_zone` | `zone:lock`, `rhythm:*`, zone channel `chat:send` while not standing in the zone |
| `zone_locked`, `zone_private`, `knock_pending` | Asking to enter in the wrong state |
| `focus_active`, `focus_not_active`, `rhythm_active`, `rhythm_not_active` | Wrong focus / shared rhythm state |
| `cap_reached` | Over a daily cap (for example giving the 5 thanks per day) |
| `internal`, `unavailable` | Server error; the client may retry |

Heavily exceeding the frequency (5 times the limit within 10 seconds, proposed) → `connection:closing {reason: rate_limited, retryable: true, retryAfterMs: 10000}`.

## 6. Message table

C→S frequencies are per-connection limits (sliding window); exceeding drops the message and returns `message:rejected`. `avatar:unstuck` also has a per-user, per-space cooldown that survives connection replacement while that `SpaceSim` is active. S→C frequencies are the maximum the server sends. Schemas: `contracts/schemas/<Name>Message.json`, name = PascalCase of `type` + `Message` (for example `zone:cancel_knock` → `ZoneCancelKnockMessage.json`).

### Client → server

| `type` | Main fields | Maximum | Ack | Section |
|---|---|---|---|---|
| `connection:ping` | `clientT` | 1/second | | §2 |
| `space:join` | `spaceId, protocolVersion, clientVersion?` | 2/10 seconds | | §2 |
| `space:leave` | — | 1/second | | §2 |
| `avatar:move` | `tick, dx, dy, dir?` | 20/second | tick | §3 |
| `avatar:unstuck` | `clientMsgId` | 1/10 seconds | ✓ | §3 |
| `camera:view` | `tx, ty, tw, th, zoomLevel` | 4/second | | §3 |
| `presence:set` | `state` (`online`/`away`/`busy`) | 1/second | | §7 |
| `emote:send` | `emoteKey` | 1/second | | §7 |
| `map_ping:send` | `x, y` | 1 per second per person | | §7 |
| `zone:lock` / `zone:unlock` | `clientMsgId` / `clientMsgId, zoneId?` | 2/5 seconds | ✓ | §8 |
| `zone:knock` | `clientMsgId, zoneId` | 1/10 seconds | ✓ | §8 |
| `zone:cancel_knock` | `zoneId` | 2/second | | §8 |
| `zone:answer` | `clientMsgId, userId, accept` | 5/second | ✓ | §8 |
| `media:renew` | `mediaRoom` | 1/10 seconds | | §8 |
| `media:set_publishing` | `publishing` | 4/second | | §8 |
| `media:mute_member` | `userId` | 2/5 seconds | | §8 |
| `table_tennis:join` | `tableKey` | 4/second | | §10a |
| `table_tennis:aim` | `matchId, x` | 24/second | | §10a |
| `table_tennis:swing` | `matchId, spin` | 8/second | | §10a |
| `table_tennis:leave`, `table_tennis:rematch` | `matchId` | 4/second each | | §10a |
| `table_tennis:watch`, `table_tennis:unwatch` | `tableKey` | 4/second each | | §10a |
| `chat:send` | `clientMsgId, channel, text, mentions?, mentionAll?, toUserId?, fileIds?, chatImageIds?` | 5/10 seconds | ✓ | §9 |
| `focus:start` | `clientMsgId, rhythm, label?` | 2/5 seconds | ✓ | §10 |
| `focus:stop` | `clientMsgId` | 2/5 seconds | ✓ | §10 |
| `focus:confirm` | `focusSessionId, checkId` | 1/second | | §10 |
| `rhythm:start` | `clientMsgId, rhythm` (`25_5`/`50_10`) | 2/5 seconds | ✓ | §10 |
| `rhythm:stop` / `rhythm:join` / `rhythm:leave` | `clientMsgId` | 2/5 seconds | ✓ | §10 |
| `item:set_state` | `clientMsgId, spaceItemId, state` | 2/second | ✓ | §11 |
| `thanks:send` | `clientMsgId, toUserId, fileId?` | 5/minute | ✓ | §11 |
| `recorder:request` | `clientMsgId, spaceItemId` | 1/10 seconds | ✓ | §11a |
| `recorder:consent` | `clientMsgId, recordingId, accept` | 5/second | ✓ | §11a |
| `recorder:stop` | `clientMsgId, spaceItemId` | 2/second | ✓ | §11a |

### Server → client

| `type` | Main fields | Sent to | Frequency |
|---|---|---|---|
| `table_tennis:state` | `match` or `null` | seated players | on change and game ticks |
| `table_tennis:spectator_state` | `match` | admitted spectators of this table | immediately on admission, then on change and game ticks |
| `table_tennis:watch_ended` | `tableKey` | the connection leaving the spectator view | on termination |
| `table_tennis:tables_changed` | `tableKeys` | joined space | after the snapshot and whenever the set of tables with a watchable match changes |
| `connection:pong` | `clientT, t, tick, late, slackMs?` | the pinger | per ping |
| `connection:closing` | `reason, retryable, retryAfterMs?` | the connection being closed | |
| `message:acked` | `clientMsgId, refId?, t` | the sender | |
| `message:rejected` | `clientMsgId?, refType, code, detail?, retryAfterMs?` | the sender | |
| `space:snapshot` | `spaceId, tick, t, protocolVersion, self, spaceLevel, avatars, zones, areas, spaceItems, activeMeetups, zoneAccess?, recorders?` | the person who just joined | on join/reconnect/move |
| `avatars:delta` | `tick, t, avatars, farAvatars?` | whole space (phase 1) / each connection (phase 2) | 15/second |
| `avatar:joined` / `avatar:left` | `avatar` / `userId, shortId` | whole space | |
| `avatar:look_changed` | `userId, look` | whole space | |
| `presence:changed` | `userId, presence` | whole space (per privacy settings) | batched per tick |
| `emote:shown` | `userId, emoteKey` | whole space | |
| `map_ping:shown` | `x, y, zoneId \| null, t, expiresAt` | joined occupants of the room, or of the lobby when `zoneId` is `null` | |
| `zone:entered` | `zoneId, userId, via, context?` | whole space; `context` only in the copy for the person entering | |
| `zone:left` | `zoneId, userId` | whole space | |
| `zone:blocked` | `zoneId, reason, canKnock` | the blocked person | 1/2 seconds per zone |
| `zone:locked` / `zone:unlocked` | `zoneId, byUserId` / `+ reason` | whole space | |
| `zone:access_changed` | `zoneIds, t` | only the people whose list changed | when that person's `zone_access` changes |
| `zone:knocked` | `zoneId, userId, displayName, expiresAt` | people in the zone + the requester | |
| `zone:knock_answered` | `zoneId, userId, outcome, byUserId, passUntil` | people in the zone + the requester | |
| `zone:configured` | `zoneId, name, privacy, mode` | whole space | |
| `media:granted` | `mediaRoom, zoneId, url, token, expiresAt, canPublish` | one user | |
| `media:revoked` | `mediaRoom, reason` | one user | |
| `media:publishing_changed` | `userId, publishing` | whole space | on change |
| `media:muted` | `byUserId` | the muted person | once per accepted request |
| `chat:message` | `chatMessage` | by channel (§9) | |
| `chat:history` | `channel: zone, zoneId, chatMessages ≤ 50` | the person who just entered the zone | |
| `chat:removed` | `chatMessageId, channel` | the people who received the message | |
| `focus:started` / `focus:ended` | `focusSession` / `focusSessionId, reason, focusedMinutes…` | every tab of the user | |
| `focus:check` | `focusSessionId, checkId, deadline` | user | ~1/60 minutes |
| `rhythm:state` | `zoneId, zoneRhythm \| null` | people in the zone | on change |
| `item:placed` / `item:moved` / `item:removed` | `spaceItem` / `spaceItemId, tx, ty…` / `spaceItemId` | whole space | |
| `item:state_changed` | `spaceItemId, state, byUserId` | whole space | |
| `area:unlocked` | `areaKey, questId` | whole space | |
| `quest:progressed` | `questId, progress, target, completed` | user or whole space | 1/5 seconds per quest |
| `space:level_changed` | `spaceLevel` | whole space | |
| `wallet:changed` | `owner, ownerId, currency, balance, delta, reason, ledgerEntryId` | user (personal wallet) / whole space (fund) | |
| `files:changed` | `zoneId, fileId, change` | whole space | `zoneId` is always empty |
| `meetup:starting` | `meetup` | people who answered yes/maybe, and invitees who have not answered, who are online | 1 time, 10 minutes before |
| `meetup:started` / `meetup:ended` | `meetup` (`ActiveMeetup`) / `meetupId, zoneId` | whole space; people without `meetup.view` get the generic form (§11) | `meetup:started` again when what the receiver may see changes |
| `meetup:changed` | no payload | whole space | once per saved create, update or cancellation; reload the authorized list over REST |
| `meetup:rsvp_changed` | `meetupId, counts` (`MeetupRsvpCounts`) | whole space (not sent for invited-only meetups) | once per saved RSVP |
| `thanks:given` | `thanksId, fromUserId, toUserId, fileId` | the two people + people in the same zone | |
| `notification:created` | `notification, unreadCount` | every tab of the user | |
| `recorder:consent_requested` | `recordingId, zoneId, spaceItemId, byUserId, expiresAt` | everyone in the zone, or one newcomer blocked with `reason: recording` | |
| `recorder:state` | `zoneId, spaceItemId, recording: {recordingId, status, byUserId, startedAt} \| null, reason` | whole space | |

## 7. Presence and emotes

| Rule | Detail |
|---|---|
| `presence:set` | The client sends `busy` (set by yourself), `away` (no activity seen for > 10 minutes; only used for display, **not** used for rewards), `online` (came back). `offline` is set by the server |
| `activity` | Set by the server: `focusing` when there is a focus session (unless `UserSettings.privacy.showFocusing = false`), `in_meetup`, `sharing_screen` |
| Privacy | With `privacy.presenceVisibleTo = nobody` others see `offline` but the avatar still walks on the map (proposed; see open points) |
| Emote | `emote:send {emoteKey}` → `emote:shown` to the whole space; shown above the avatar's head for 3 seconds using the matching Fluent Emoji 3D image. Keys 1–6 follow 13-avatar §2 in order — `wave`, `heart`, `laugh`, `thumbs_up`, `thumbs_down`, `party` (`EMOTE_KEYS`); any other key → `message:rejected {code: validation_failed}` and nothing is shown |
| Map ping | `map_ping:send {x, y}` marks a point, never a person. World requires a joined sender and a point inside the sender’s current room, or a point outside every room when the sender stands in the lobby. It emits `map_ping:shown {x, y, zoneId, t, expiresAt}` (`zoneId` is `null` for the lobby) only to joined occupants of that room, or only to joined avatars standing in the lobby, including the sender. The server caps accepted pings at one per second per user and sets expiry to three seconds. No storage or cross-room fan-out. |

## 8. Zones, room lock, asking to enter, media

### Entering/leaving a zone

1. The client only sends `avatar:move`. `SpaceSim` sees the avatar step across the zone boundary.
2. Not allowed in (`private` and not in `zone_access` (postponed), locked, reserved for a private event, or recording and the person has not agreed to this recording, §11a): the boundary becomes a wall, send `zone:blocked {reason, canKnock}`.
3. Allowed in: world writes `zone_visits`, emits BusEvent `zone.entered`, then sends in order:
   - `zone:entered` to the whole space (the copy for the person entering has `context`: shared rhythm, ongoing event as that person may see it (§11), people asking to enter);
   - `chat:history` (50 latest messages from the last 24 hours) to the person entering;
   - `media:granted` for `zone-{zoneId}` (`canPublish = false` if the zone is `quiet`, or `stage` and not on the stage).
4. Leaving the zone: `zone:left` to the whole space, `media:revoked {reason: left_zone}` to the person leaving, BusEvent `zone.left`; the client returns to the media room `space-{spaceId}` (proximity), connecting only when someone is near (§8 Media).

`via` (`ZONE_ENTRY_KINDS`): `walk` (walked in normally), `knock` (accepted), `admin` (retained only for old rows; new zone entries never use it), `meetup_guest` (an invitee of an ongoing event in the zone).

### Room lock and asking to enter

| Step | Message | Rule |
|---|---|---|
| Lock | `zone:lock` → `zone:locked` (whole space) | Only a person in an `open` zone. A `private` zone does not need locking |
| Blocked | `zone:blocked {reason: locked, canKnock: true}` | The client shows the **Xin vào** (Ask to enter) button |
| Ask to enter | `zone:knock {zoneId}` → `zone:knocked` (people in the zone + the requester) | Must stand ≤ 2 tiles from the boundary (proposed). Each user has one pending request per zone; after `declined` wait 30 seconds before asking again (proposed); at most 3 requests every 5 minutes per zone, beyond that `message:rejected {code: rate_limited, retryAfterMs}` (each request notifies the whole room, so pestering must be blocked) |
| Answer | `zone:answer {userId, accept}` → `zone:knock_answered` | Anyone in the zone; the first answer wins, later ones receive `message:rejected {code: conflict}` |
| Expiry | `zone:knock_answered {outcome: expired}` | 60 seconds with no answer (proposed) |
| Cancel | `zone:cancel_knock` → `zone:knock_answered {outcome: cancelled}` | A requester who walks more than 4 tiles away also cancels automatically (proposed) |
| Admitted | `outcome: accepted, passUntil` | Has a "pass-through ticket" until `passUntil` (60 seconds, proposed) or until leaving the zone |
| Unlock | `zone:unlock {zoneId?}` → `zone:unlocked {reason: manual}` | Without `zoneId`, unlocks the zone the sender occupies. With `zoneId`, only Owner/Admin may unlock that zone from outside; others receive `forbidden`. The last person leaves the zone → `zone:unlocked {reason: emptied, byUserId: null}`. If at least one person remains but none may unlock (every remaining occupant is a guest/visitor; Owner/Admin count as able to unlock), the zone unlocks with `reason: no_unlocker` and `byUserId: null`. Both automatic unlock reasons cancel pending requests; automatic unlock happens within ≤ 2 s |

The lock state and requests to enter are in Redis, written by world; the snapshot has `ZoneState.locked` so the map shows the padlock at every zoom level.

### Renaming and zone settings

Only Owner/Admin, over REST `PATCH /v1/spaces/:spaceId/zones/:zoneId`. **The room name does not change with events.** api emits `zone.configured` → world sends `zone:configured` to the whole space; if `accessChanged` is `true`, world reloads the `zone_access` of the people connected in that space and sends `zone:access_changed` to whoever's list changed (reloaded from the DB, so receiving a duplicate event is still safe); if it becomes `private`, people without permission who are in the zone are left alone until they leave; the same holds when someone loses access or a role (`02-domain.md` §2.2).

### Media

| Media room | When | Token |
|---|---|---|
| `space-{spaceId}` | Granted right after `space:snapshot`; the client joins only while another avatar in the lobby is near and someone in that pair has media on (below) | `media:granted {zoneId: null}`; proximity connects automatically < 3 tiles, off > 3.6 tiles, at most 12 received video streams |
| `zone-{zoneId}` | Granted on entering a zone; the client joins only while someone else is in the zone or the zone is recording, and someone in the zone has media on (below) | `media:granted {zoneId}` |

The server still grants both rooms as above; the client decides when to be connected, because LiveKit counts every connected minute of every participant whether or not the microphone or camera is on (owner decision 15/12/2026, see `_decisions.md`):

| Rule | Value |
|---|---|
| Media on | A person has media on while their microphone or camera is on and their grant allows publishing, or they share (or are starting to share) the screen. The client tells world with `media:set_publishing {publishing}` on every change; world keeps it on the avatar (`Avatar.publishing` in `space:snapshot` and `avatar:joined`, missing means `false`) and sends `media:publishing_changed {userId, publishing}` to the whole space. World turns it off when the connection drops and ignores turning it on during the grace period; after `space:snapshot` the client sends its state again. An idle client (below) reports `false` |
| Space room | Connect when another avatar standing in the lobby (not in a zone, not the NPC) is < 3 tiles away and that person or the user has media on; that person stays "near" until > 3.6 tiles (same hysteresis as proximity) |
| Zone room | Connect when at least one other avatar is in the same zone, or a recorder of that zone is pending or recording (§11a), and someone in the zone, the user included, has media on. Turning something on is heard after the short time it takes to connect (owner accepted, 15/12/2026) |
| Leaving | When the rule above stops holding, stay connected 30 seconds more (someone walking past or stepping out briefly), then disconnect |
| Idle | Disconnect when there was no activity for 10 minutes on a visible page, or for 2 minutes while the page is hidden. Activity is a pointer, key, wheel or touch event on the page, the page becoming visible, the local user speaking, or a received participant speaking. Never idle while sharing the screen or while the user's zone is recording |
| Coming back | Any activity reconnects at once when the room rule holds; an expired token is renewed with `media:renew` first |
| While waiting | No token renewal is sent. The microphone and camera wishes are kept and the controls stay usable (`canPublish` follows the grant); turning one on counts as media on, so the room connects when the rule holds, and the wish applies on connect. Screen sharing is offered in a zone room that is connected or has company; starting it while waiting connects first, then shares |

The token expires after 10 minutes: the client sends `media:renew {mediaRoom}` when ≤ 5 minutes remain; the server returns a new `media:granted`. World signs the token with the shared function in `packages/services` (the same function as REST `POST /v1/spaces/:spaceId/media-tokens`).

The server also removes the participant itself, so access does not depend on the client obeying `media:revoked`: on leaving a zone it removes the person from `zone-{zoneId}`; when a person is removed from or leaves the space (membership lost) it removes them from `space-{spaceId}` and from the zone room they were in. Removal revokes the tokens issued up to and including that second, and a new token for the same room is signed from the next second on. A zone room is removed a second time once the closed zone visit is stored, unless the person is back in the zone.

`media:mute_member {userId}` uses the sender's current role and the target's current zone from World state with the `member.mute` rule (`02-domain.md` §2.1): Owner/Admin may mute people lower than them; the host of an ongoing event may mute a member or guest in that event's zone. World asks the media provider to mute only the target's microphone track in `zone-{zoneId}`, or `space-{spaceId}` while the target is in the lobby. Rejections use `message:rejected`. On success, World sends `media:muted {byUserId}` only to the target; the web turns off their microphone toggle and shows “<display name> đã tắt mic của bạn”. This is not a hard lock: the person can turn their microphone on again.

## 9. Chat

| Channel | The client sends | Who receives `chat:message` | History |
|---|---|---|---|
| `space` | `{channel: "space", text, mentions?, mentionAll?, fileIds?}` | the whole space (except that people who muted space chat in `MemberSettings` get no notification, they still see messages) | REST `GET /v1/spaces/:spaceId/chat-messages?channel=space` |
| `zone` | `{channel: "zone", text, mentions?, mentionAll?, chatImageIds?}`, **does not send `zoneId`** | people standing in the zone according to the server position | `chat:history` on entry; more over REST (private zone: must have permission to enter) |
| `dm` | `{channel: "dm", toUserId, text, mentions: [], mentionAll?, chatImageIds?}` | the two people, in every tab and every space (through the Redis user topic) | REST `GET /v1/me/dm-threads/:userId` |

- `mentions` is an array of user IDs with at most 10 submitted IDs; omitted means `[]` until the web sends the field. The server removes duplicate IDs, the sender and nonmembers. In a private zone, it also removes members without permission to enter. Nonempty DM mentions and more than 10 submitted IDs get `validation_failed`. The readable `@name` stays in `text`; only the validated IDs count. `RtChatMessage` and `chat:history` carry the validated `mentions` array.
- `mentionAll` is an optional boolean that defaults to `false`. Only the Owner or Admin of the space may set it to `true` in a space or zone channel; other roles get `forbidden`. A `dm` with `mentionAll: true` gets `validation_failed`. In a space channel, `@all` means every member of the space; in a zone channel, it means everyone standing in that zone according to the server position. The worker creates notifications from `chat.sent` for this audience and follows existing notification settings. `RtChatMessage`, `chat:history` and REST v2 `ChatMessageV2Dto` carry `mentionAll`.
- World writes `chat_messages`, emits `chat.sent` without content but with validated `mentions`, `mentionAll`, `fileIds` and `chatImageIds`, and acks with `refId = chatMessageId`. `chat.sent` uses envelope version 2 because its image reference changed type.
- `toUserId` is forbidden for channels other than `dm`. A DM blocked by `UserSettings.privacy.dmFrom` → `forbidden`.
- Up to five checked PNG, JPEG, WebP or GIF images can be attached with an optional caption. `fileIds` and `chatImageIds` each contain at most five unique IDs; they cannot both be nonempty. Space messages use `fileIds`; Room and DM messages use `chatImageIds`. Text-only messages still require nonempty text after trimming. The 5 per 10 seconds chat rate limit is unchanged.
- In `space`, upload each image over REST with `source: chat` and use `fileIds`; each file stays in the cabinet folder "Từ chat" (From chat). In `zone` and `dm`, upload each image through the private chat image endpoint and use `chatImageIds` instead of cabinet files. Each ID is checked for the same membership, ownership and destination rules as a single image. Only one accepted message can claim each private image. World binds all images to the actual send-time audience: the room's recipients according to World for `zone`, or the sender and intended peer for `dm`. If the sender changes room or DM peer, an earlier upload cannot be attached to the new audience. Normal chat restrictions still apply.
- Realtime and history carry ordered image ID lists, never object keys, bytes or signed URLs. Each private inline URL lasts five minutes and requires both the send-time audience and current permission to read the parent message, including room history, private-zone or DM rules. A deleted message never produces a new URL. Inline rendering does not record an open.
- `text` is trimmed and at most 2000 characters. It may be empty only when the matching nonempty image list is present and every image passes verification. For Xóm images, keep `GET /v1/files/:fileId/chat-image`. For private images, use `GET /v1/chat-messages/:chatMessageId/image?chatImageId=:chatImageId`; omitting the selector keeps the single-image behavior for older clients.
- The composer previews up to five images and allows removing each before sending. One image renders large; two to five render in a grid.
- Bubbles: `space`/`zone` messages show for 4 seconds above the avatar's head, hidden at the overview level (the client does it itself from `chat:message`).
- Deleting a message: REST → `chat:removed`.

## 10. Focus sessions and shared rhythm

| Step | Message | Rule |
|---|---|---|
| Start | `focus:start {rhythm, label?}` → ack (`refId = focusSessionId`) + `focus:started` | One session per user. A second start from the same connection returns `focus_active`. Starting from another tab or xóm ends the old session with `replaced`. Emits `focus.started` |
| Check-in | `focus:check {checkId, deadline}` | About once every ~60 minutes. No keyboard/mouse measuring, no requirement for the tab to be visible |
| Answer | `focus:confirm {focusSessionId, checkId}` or REST `POST /v1/me/focus-confirmations` (from a push notification) | Past `deadline` (10 minutes) → `focus:ended {reason: check_missed}`, counted up to the last answer |
| Stop | `focus:stop` → `focus:ended {reason: stopped}` | The focused part is still counted. Disconnected beyond the grace period → `disconnected` |
| Reward | — | World emits `focus.ended`; worker computes Xu (1 Xu/5 minutes, diminishing, cap) then sends `wallet:changed` |

Shared rhythm (`ZoneRhythm`, Redis `rhythm:{zoneId}`):

| Step | Message | Rule |
|---|---|---|
| Start | `rhythm:start {rhythm: "25_5" \| "50_10"}` | A person in the zone; the starter joins automatically. The zone already has a rhythm → `rhythm_active` |
| Join/leave | `rhythm:join` / `rhythm:leave` | Joining midway enters the running cycle. Leaving the zone leaves automatically |
| Turn off | `rhythm:stop` | The person who started it, Owner/Admin, or anyone in the zone once the starter has left (`02-domain.md` §2.1); an empty zone turns it off by itself |
| State | `rhythm:state {zoneId, zoneRhythm}` | Sent to people in the zone whenever it changes (start, stop, join, leave, phase change). The client counts down by itself from `startedAt`; `phase`, `phaseEndsAt` for quick display. |

Joining a shared rhythm (`rhythm:join`, or the rhythm that starts for its starter) also starts a focus session that follows the zone's cycle when the person has none (`02-domain.md` §4.2); an existing session keeps its own ids and takes the zone's rhythm. The user setting `focus.autoJoinZoneRhythm` (ask every time, always join, never join) decides whether the web sends `rhythm:join`; the server never joins a person by itself.

## 10a. Table tennis

World validates membership, table, avatar position, elevation and seat occupancy on `table_tennis:join {tableKey}`. One seat per user in a World process. Movement pauses while seated. `table_tennis:aim {matchId, x}` sets the paddle target from 0 to 1000; only the authenticated seat at the matching table can send it. Only the participants receive `table_tennis:state`.

World steps the paddles and ball at 15 Hz on a field of 1000 by 1600 units. The north end serves first and serve alternates after each point. **Serve:** the ball waits in front of the server's paddle (`y = 90` north, `y = 1510` south, `z = 0`, following the paddle's `x`); `table_tennis:swing {matchId, spin}` from the server sends it; after 5 seconds (`SERVE_TIMEOUT_MS`) the server serves with `spin = 0`. A swing in the first 600 ms (`SERVE_LOCK_MS`) of the serve is ignored, so a late press from the last rally does not serve. **Swing:** `table_tennis:swing` (`spin` from -1 to 1, 8 per second) opens a 240 ms window (`SWING_WINDOW_MS`) and starts a 350 ms cooldown (`SWING_COOLDOWN_MS`) during which further swings are ignored; each accepted swing raises the player's `swingSeq`. **Return:** a paddle that covers the ball (`|offset| <= 1`) always returns it. Inside a swing window with `|offset| <= 0.75` it is a smash: the speed along the table is the rally speed times 1.38, at most 124 units per tick, on a lower arc; a swing with `0.75 < |offset| <= 1` adds 15%; no swing is a normal return. The rally speed starts at 46 units per tick and adds 2 per return, at most 94. **Spin:** at contact `spin` is the swing's `spin` plus the paddle's sideways speed divided by 170, kept within -1 to 1; each tick in flight adds `spin × 2.8` to the sideways speed, and a sideline reverses the ball and multiplies `spin` by -0.5. `lastShot` is `smash`, else `spin` when `|spin| >= 0.45`, else `normal`. **Height:** the ball has a height `z >= 0`. Each shot picks a parabola that lands once on the opponent's half (a normal shot at 75% of the remaining length with a 150-unit apex, a smash at 88% with a 70-unit apex), so the ball clears the net at `y = 800` above `z = 24`; the bounce keeps 62% of the falling speed and raises `lastBounce = {x, y, seq}`. **Rally:** `rally` counts successful returns and goes back to 0 at each point. A miss awards one point to the other end; first to 7 wins. Seats expire after two minutes of waiting or 30 seconds after a result. Both players can request `table_tennis:rematch {matchId}` to start a fresh match after a completed game.

An unexpected player disconnect pauses play for up to 30 seconds. Rejoining the same space in time resumes the same seat. Expiry or `table_tennis:leave {matchId}` releases the table and reports the departure. State is held in memory for the lifetime of the World process. The game does not grant Xu or XP or persist match history.

### Watching a match

1. Send `table_tennis:watch {tableKey}` after joining the space. World resolves the table **only in the connection's current space**. The authenticated user must still be a member. Check membership before looking up the match. A table key is local to a map and grants no access by itself. Ignore client-supplied space, identity or seat fields. Use `message:rejected` (§5) before revealing any state. Return `not_joined` before joining, `forbidden` without membership, `not_found` without an ongoing two-player match at this table and `conflict` if the requester already holds a player seat or all spectator slots are taken.
2. Admit at most **8 spectators per table**, excluding the two players. Count active watching connections for that table in that space. Check and reserve a slot together. Repeating a watch on the same connection and table refreshes its snapshot without using another slot. Spectating never assigns a seat or changes avatar movement, the clock, serve, score, pause, result or rematch votes.
3. Send a full `table_tennis:spectator_state` immediately, including when joining mid-rally. Subsequent frames replace the entire view in connection order. The `match` object carries `tableKey`, `matchId`, phase, serving side, deadline, both paddle positions, scores and swing sequences, ball, bounce, shot, rally, winner and departure. Both `north` and `south` require the player’s display name (`name`). Omit `userId` and the rematch vote (`ready`) from both paddles. Show `serve`, `playing`, `paused` and `result` as reported by World. Discard frames from an old connection or a table the user has stopped watching.
4. While a connection is watching, World ignores every table tennis play control from that connection, including `join`, `aim`, `swing`, `leave` and `rematch`. A supplied match ID cannot grant control. Only a seated player can affect the match. To play, stop watching first and use normal seat admission.
6. `table_tennis:tables_changed` lists the tables whose match is watchable (the same condition that makes `table_tennis:watch` succeed). The client labels the table prompt “Xem trận” instead of “Chơi bóng bàn” for those tables and sends `table_tennis:watch` on interact. Playing still requires standing at an end of the table. The message is additive, no protocol bump.
5. `table_tennis:unwatch {tableKey}` releases only the sender's subscription. Also release it on loss of membership, space change, disconnect or match end. If play reaches a result, deliver that snapshot before closing the view on expiry or replacement by a rematch. Stop delivery immediately and send `table_tennis:watch_ended {tableKey}` if connected. Clear the view on termination or disconnect. Reconnect requires joining the space and requesting a fresh watch with all checks repeated. There is no spectator grace period or automatic transfer to another match.

World remains authoritative at 15 Hz. The World implementation must test two players with eight connected spectators receiving updates, verify that the ninth is refused, and measure tick work including fan-out against the 1,000/15 ms budget. Cover cross-space denial, input isolation, leaving and reconnecting. Local practice (§6.2 of `10-ui.md`) sends no table tennis messages.

## 11. Items, areas, wallets, documents, events, thanks

| Flow | Message |
|---|---|
| Buying an item | REST `POST /v1/spaces/:spaceId/purchases` (Idempotency-Key) → api writes the ledger + `space_items`, emits `item.purchased` (+ `wallet.changed`) → World sends `wallet:changed` (fund) to the whole space and sends `item:placed` when the item is placed. A stored item occupies no slot and does not appear on the map. |
| Moving/storing an item | REST → `item.moved` / `item.removed` → `item:moved` / `item:removed`. World updates the collisions of `SpaceSim` |
| Radio, projector | `item:set_state {spaceItemId, state}` → `item:state_changed`. Radio: `startedAt` so every client plays in sync; projector: `fileId`, `page`. The state is stored in `space_items.state`, written by world (`03-architecture.md`) |
| Built-in coffee radio | Owner, Admin and Member can toggle the built-in radio in the coffee zone while on the ground and within two tiles. World assigns the station, source volume and `startedAt`; starting an already playing radio preserves its start time. The client uses master and radio device volume and fades linearly to zero at eight tiles. The radio is silent outside its zone. Stations and licensed tracks are listed in 02 §"Radio stations"; the first station is `coffee_lofi`. |
| Opening an area | Contribute Xu over REST `POST /v1/quests/:questId/contributions` → `build.contributed`; worker adds progress (including the activity goals from other BusEvents). **All** goals met: worker writes `space_areas`, emits `area.unlocked` → world reloads collisions, sends `area:unlocked` (remove the blocking wall, fireworks). There is no manual "claim reward" step |
| Quests | Worker emits `quest.progressed` → `quest:progressed` (batched 1/5 seconds) |
| Wallet | Worker/api emit `wallet.changed` → `wallet:changed`. Worker emits `space.level_changed` → `space:level_changed` for fund level increases. |
| Documents | `file.added` / `file.removed` → `files:changed {zoneId, fileId, change}`; the client reloads the list over REST |
| Events | Reminder job → `meetup.reminded` (`meetupId`, `startsAt` of the occurrence, `userIds`) → `meetup:starting` ("Đi tới" (Go to) button: the client finds the path itself and sends `avatar:move`). At start time: `meetup.started` → `meetup:started` (sign on the map); at end time: `meetup:ended` |
| Private events | `space:snapshot.activeMeetups`, `zone:entered.context.activeMeetup` and `meetup:started` carry an `ActiveMeetup`, built by world for each receiver. Without `meetup.view` (`02-domain.md` §2.1: an `invited` event, and the receiver is not host, invitee, Owner or Admin) `title` and `hostId` are both `null`; `meetupId`, `zoneId`, `startsAt` and `endsAt` stay, and the client shows "Sự kiện riêng" and the time. When the role of a person, the invitee list or `visibility` changes during the event, world sends `meetup:started` again to the people whose view changed; it replaces the entry with the same `meetupId`. An edit hidden from a person is not sent to them |
| Calendar changes | REST create, update or cancel → `meetup.created`, `meetup.updated` or `meetup.cancelled` → world sends the detail-free `meetup:changed` signal. Clients reload their authorized list over REST; no meetup identifier, title, room or invitation is included in the signal. |
| RSVP counts | `PUT /v1/meetups/:meetupId/rsvp` saves the answer → api emits `meetup.rsvp_changed` with `meetupId` and the new counts → world sends `meetup:rsvp_changed {meetupId, counts}` to the whole space within 2 seconds. The list of people who answered still reloads over REST. |
| Thanks | `thanks:send` → ack (`refId = thanksId`) + `thanks:given`; emits `thanks.sent`, worker adds 3 Xu per the rules (the two were in the same zone within the last 5 minutes, cap receive 10 / give 5 per day) |
| Notifications | When in-app is enabled, worker writes `notifications` and emits `notification.created` → `notification:created`; when push is enabled and in-app is disabled, worker emits `notification.push_requested` without a `Notification` row |

### Shared radio controls

An optional `radioControl` on `item:set_state` requests `select` with `trackId`, `next`, `repeat` with `mode`, or `seek` with `trackId` and integer `offsetMs`. World checks current membership, interaction reach and playlist revision. Only Owner/Admin may seek. World sets `startedAt` to server time minus the playlist prefix and current offset. With `repeatMode=one`, `repeatIndex` selects the track and elapsed time after its prefix wraps within that track. With `off`, `endsAt` is the exclusive server deadline. Absent mode means `all`. Only World commits and broadcasts the new state. A plain start begins at the first track. Selection requires a track in the current playlist and preserves repeat mode. World uses its prefix with zero offset unless it is already playing, in which case playback continues unchanged.

### Private radio playlist changes (#322)

API emits `radio.playlist_changed` for the xóm when a finalized track is added, entries are reordered or a track is removed. World reads the new ordered playlist and keeps the currently playing track and offset by recalculating `startedAt`. If that track was removed, World starts its successor at offset zero, wrapping to the bundled track when needed. World broadcasts the authoritative radio state with `playlistRevision` through `item:state_changed` and includes it in snapshots. A client reloads its xóm's playlist when the revision changes. The existing station and volume behavior is unchanged; there is no shared voice-chat audio output.

## 11a. Recorder

F-MED-11 (`02-domain.md` §4.12). The writer of `recordings` is world; api only reports the egress result (`06-data.md` §3).

| Step | Message | Rule |
|---|---|---|
| Ask | `recorder:request {spaceItemId}` (E next to a `recorder`) | Needs `recorder.start`. Owner/Admin qualify, as does a member hosting an uncancelled, nonrecurring event in that zone with `starts_at <= now < ends_at`. Recurring events are deferred to #378. The avatar stands in the recorder's zone; at most one live recording per recorder. World inserts `recordings` with `status = pending` and sends `recorder:consent_requested {expiresAt = now + 60 s}` to everyone in the zone, and `recorder:state {recording.status: pending}` to the whole space. The requester counts as agreeing. Only real people (`Avatar.human`) are asked and counted in this section; an NPC in the zone is never asked, never blocks and is never shown the REC light. |
| Agree | `recorder:consent {recordingId, accept}` | Anyone entering while consent is pending gets the same offer with the original deadline. After `space:snapshot`, World resends a still-pending request with its original `expiresAt` to a resumed occupant who has not answered. `accept: false` does not cancel: World moves that person just outside the zone, to the nearest free standable tile outside it (the same exit path as `avatar:unstuck`, so `zone:left`, media revocation and the `zone.left` fact still happen; a lobby spawn position when no tile is free), and sends them `zone:blocked {reason: recording, canKnock: false}`; to come back they follow the Newcomer row. Before starting Egress, World waits for LiveKit to confirm removal of every decliner from the zone media room, for at most 10 seconds (`RECORDER_DECLINER_REMOVAL_TIMEOUT_MS = 10,000`). If any removal is not confirmed by then, World starts no Egress and finishes the request with the existing `failed` reason so the requester can try again. No answer within 60 seconds counts as consent. If the requester leaves the zone before REC, the request is cancelled with `requester_left`; if the zone empties first, `emptied`. When everyone left in the zone has answered, or at the deadline, and every decliner's removal has been confirmed, World calls `Recorder.startZoneRecording` for media room `zone-{zoneId}` through the recording layout page (Layout row) to `spaces/{spaceId}/recordings/{uuidv7}.mp4`, sets `status = recording`, `started_at`, `egress_id`, emits `recording.started` and sends `recorder:state {recording.status: recording}` (the REC light). If the egress does not start, `status = failed`, `reason: failed`. |
| Layout | LiveKit Egress opens `{WEB_ORIGIN}/recording-layout?recordingId={recordingId}` (`RECORDING_LAYOUT_PATH`) | The page joins `zone-{zoneId}` with the `url` and `token` that Egress adds to the address, so the app defines no parameter named `url`, `token` or `layout` and needs no token of its own. Speaker view: the shared screen fills the main frame when there is one, otherwise the loudest speaker (from LiveKit's active speakers); the other people form a strip of at most 4 cameras on the right with "+N người khác". When there is no shared screen, the main frame holds its current speaker for 1.5 seconds before switching to a new loudest speaker (`MAIN_SPEAKER_HOLD_MS`). It records the cameras, microphones and screen shares; a whiteboard appears only when someone shares a screen showing it. |
| Newcomer | `zone:blocked {reason: recording, canKnock: false}` + `recorder:consent_requested` to that person | While a recording runs, someone who has not agreed to it cannot enter. They have 60 seconds from the offer to answer. After `space:snapshot`, World resends an unexpired offer to a resumed blocked person with the same `expiresAt`. World rejects late replies and keeps the person outside. `accept: true` lets them in (like a knock pass); `false` keeps them out. |
| Stop | `recorder:stop {spaceItemId}` | Allowed to the person who started it and to Owner/Admin. Stopping before REC lights up or refusing consent from inside the zone after REC lights up returns `conflict`. Also stops by itself when the zone empties (`emptied`) or after 2 hours (`time_limit`). World calls `Recorder.stop`, sets `status = processing`, `ended_at`, `end_reason`, emits `recording.stopped` and sends `recorder:state {recording: null, reason}`. |
| Provider limit | `recording.egress_ended {outcome: limit_reached}` | If LiveKit ends the recording early with `LIMIT_REACHED` and a playable MP4, api reports its size and duration. World keeps the file as `ready` with `end_reason = limit_reached`, emits `recording.stopped` with that reason and sends `recorder:state {recording: null, reason: limit_reached}`. The client clears REC and tells users that recording stopped because LiveKit reached its limit. Members have the usual viewing and download access for 30 days. `sizeBytes` and `durationMs` are set for `complete` and `limit_reached` and `null` for `failed`; when finalizing a file, World treats a `complete` or `limit_reached` without them as `failed`. A `LIMIT_REACHED` whose MP4 is not playable is reported as `failed`. This applies only while the row is still `recording`: World sets `ended_at` when the event arrives and `recording.stopped.byUserId` is `null`. If World already stopped the recording (`processing`, with `stopped`, `emptied` or `time_limit`), that reason stays and the event only finishes the file. |
| Provider report during REC | `recording.egress_ended` while the row is `recording` | World logs and ignores `complete`, leaving REC on. For `failed`, World ends the recording with status and reason `failed`, clears REC and emits `recording.stopped` with `byUserId: null`. |
| Finished | `recording.egress_ended` (api, from the LiveKit webhook) while the row is `processing` | World keeps the stop reason and sets `ready` with `size_bytes` and `duration_ms`, or `failed`. Every member lists, plays and downloads it over REST for 30 days (`05-api.md`, recordings); the list also shows it while `processing` and after it `failed`. |
| Egress check | `Recorder.getEgressStatus(egressId)` | A missed webhook must not hide a recording. Once a minute, world asks LiveKit about every `processing` row whose `ended_at` is more than 2 minutes old (`RECORDING_EGRESS_CHECK_AFTER_MS` = 120,000) and finishes it the same way as the Finished row when LiveKit reports the egress complete, failed or limit reached. An egress still active is asked again on the next run. |

On startup, the single World instance cancels pending requests. It stops active recordings with reason `emptied`. Revisit recovery before running multiple instances. If all three `Recorder.stop` attempts fail, World still moves the active recording to `processing`, including an Egress that started before its row could be announced. It stores the egress ID, start time, end time and existing end reason so the egress check keeps finding the row after a restart. It logs the recording and egress IDs so operators can check for a running egress or a partial MP4 without exposing credentials.

The money part of `02-domain.md` §3 (fund ≥ 50 Xu to start, 50 Xu per hour started) is not built yet; the project owner decided on 12/12/2026 to add it when the fund exists (`_decisions.md`).

## 12. Sample flow: entering a locked zone

```
Minh (outside)          world                    An (in the zone)
 avatar:move ──────────►│ zone boundary is locked
 ◄── zone:blocked {locked, canKnock:true}
 zone:knock ───────────►│
 ◄── message:acked      │── zone:knocked ─────────► "Minh muốn vào"
                        │◄──────────── zone:answer {userId: Minh, accept:true}
 ◄── zone:knock_answered {accepted, passUntil} ──► (An receives it too)
 avatar:move ──────────►│ let through
 ◄── zone:entered {via: knock, context} (the whole space receives the copy without context)
 ◄── chat:history, media:granted (zone-{zoneId})
```

## 13. BusEvent (Redis Streams)

| Item | Convention |
|---|---|
| Stream | `bus:activity`, one consumer group per app: `worker`; `world:<instance name>` (each world instance has its own group, because consumers in the same group split the events among themselves while every world instance needs to see every `member.left` and `zone.configured`; the instance name comes from `WORLD_INSTANCE`, default `world-1`) |
| Entry | `XADD bus:activity * type <type> payload <json>`; `payload` is the whole BusEvent (JSON, not MessagePack) |
| Event retention | By **age of 7 days** (trimmed with `XADD … MINID ~ <now - 7 days>`), not by count, so that a slow or stopped worker does not lose reward events. Safety ceiling **500,000 entries** (approximate): because `XADD` accepts only one of `MAXLEN` or `MINID`, the adapter reads `XLEN` after each `XADD` and `XTRIM MAXLEN ~` when over the ceiling; hitting the ceiling is a **warning** (log/callback), not silent. Both the 7 days and the 500,000 are options with defaults |
| Redelivery | When a handler throws or the payload is broken, the event stays pending and is redelivered after exponential backoff + full jitter: wait a random 0..min(10 minutes, 30 seconds × 2^n), n = number of deliveries that have happened - 1 (first retry n = 0). The formula is shared as `fullJitterDelay` (`packages/core/src/rules/backoff.ts`, the same function as "Reconnecting" in §2). At-least-once delivery, so the receiver deduplicates by `busEventId` |
| Dead-letter | At most **5 deliveries** (the first + 4 retries). If the 5th delivery still fails, write an entry to the stream `<stream>:dead` (for example `bus:activity:dead`) containing the original fields + `error` (shortened) + `deliveries` + `failedAt`, then `XACK` on the main stream. The dead stream has its own entry count limit (default 5000) |
| Envelope | `{busEventId (UUIDv7), type, v, t (epoch ms), spaceId \| null, data}`; `v` defaults to 1, while `chat.sent` uses 2 after its breaking attachment field change |
| Names | `entity.pastTense` |
| Deduplication | Worker uses `busEventId` (or a key derived from it) as the `idempotencyKey` when writing the ledger |
| Schema | `packages/protocol/src/bus/index.ts`, `contracts/schemas/<Name>BusEvent.json`, channel `busActivity` in `asyncapi.yaml` |

| Group | Events (source) |
|---|---|
| world | `zone.entered`, `zone.left`, `focus.started`, `focus.check_requested`, `focus.ended`, `thanks.sent`, `chat.sent`, `recording.started`, `recording.stopped` |
| collab | `collab.contributed` |
| api | `focus.confirmed`, `chat.removed`, `file.added`, `file.opened`, `file.removed`, `item.purchased`, `item.moved`, `item.removed`, `item.upgraded`, `zone.configured`, `member.joined`, `member.updated`, `member.left`, `space.deleted`, `look.changed`, `privacy.changed`, `post.created`, `comment.created`, `reaction.added`, `follow.created`, `meetup.created`, `meetup.updated`, `meetup.cancelled`, `meetup.rsvp_changed`, `vote.opened`, `vote.closed`, `build.contributed`, `radio.playlist_changed`, `recording.egress_ended` |
| worker | `gathering.ended`, `meetup.started`, `meetup.ended`, `meetup.reminded`, `reward.granted`, `wallet.changed`, `quest.progressed`, `area.unlocked`, `space.level_changed`, `notification.created`, `notification.push_requested` |

`focus.check_requested {focusSessionId, userId, checkId, deadline}` is emitted once for each check-in, when it is first sent; a resend of the same `checkId` emits nothing. Worker turns it into the `focus_check` notification (`02-domain.md` §6.2) unless the `deadline` has passed.

`thanks.sent` is emitted only by world (thanks need to know who is in the same zone, so there is only the `thanks:send` path); `wallet.changed` is emitted by both api (purchases, fund contributions) and worker (rewards). For manual fund contributions, API publishes both wallet changes from committed `wallet_changes` rows. For a level increase from either fund credit source, worker publishes `space.level_changed` from `wallets.pending_space_levels` in order. Both publishers poll at startup and every second and use stable BusEvent IDs with Redis deduplication. World forwards level increases to the whole space. See `06-data.md` §3.

`notification.created` remains the signal when in-app notifications are enabled, including when Push is also enabled. If Push is enabled while in-app notifications are disabled, worker emits `notification.push_requested` with `pushDeliveryId`, `userId`, `kind`, and `data`; `pushDeliveryId` is stable across redelivery and is used as the browser notification id. Push payloads keep `kind` and `data`, including the actual `focusSessionId` and `checkId` for a focus check. At-least-once push delivery is accepted; the browser collapses retries by that stable id.

Per the #124 design (approved by the project owner on 24/10/2026), api also emits `join.requested` (`joinRequestId`, `userId`) and `join.resolved` (adds `state` approved/rejected/cancelled and a nullable `resolvedBy`) after commit; `spaceId` is the xóm of the request. Worker notifies the Owner/Admins or the requester, deduplicated by request, state and recipient. This adds BusEvents only; no existing WebSocket message changes.

## 14. Versioning and changes

| Change | What to do |
|---|---|
| Adding a new message, adding an **optional** field | Do not bump `PROTOCOL_VERSION`. The receiver must ignore unknown fields (zod `object` strips undeclared fields by default) and ignore unknown `type`s (the client logs, no error) |
| Removing a field, changing a type, changing meaning, changing the `avatars:delta` format | Bump `PROTOCOL_VERSION`, record in the Change history; world may accept 2 adjacent versions during the transition (proposed) |
| Breaking change to a BusEvent | Bump the envelope's `v` for that type |
| Every change | Edit zod → `bun run contracts` → commit `contracts/`. Test `contracts.test.ts` turns red if forgotten |

## NPC interactions (#459)

After the snapshot and on availability changes World sends one `npc:state` per resident with its stable npcKey, runtime avatar ID, status and optional navigating flag. A successful chat invitation to play table tennis sets tableTennis on the private reply. Target npc:request by npcKey (default may on legacy requests). radio_confirm carries only a single-use proposalId from the private radio card. World binds it to the requester and resident, then returns the actual result after broadcasting item:state_changed or a private failure. stop_following ends the requesting member’s follow action without consuming an AI turn. quiz_answer carries quizId, index and choice, quiz_end carries quizId. Private replies may include a calendar proposal, Radio confirmation, sources or the current quiz question. Never send the answer key. A joined member sends `npc:request` with a UUID requestId and talk, chat (1–400 trimmed characters), invite or cancel, at most four requests per second. Only the originating socket receives `npc:replied` with the same requestId, reply and optional error. No protocol bump under §14. World enforces proximity, elevation, exclusive interaction and table access. Use the regular table tennis protocol for gameplay.

A calendar proposal with action `update` carries the full resulting meetup in `event` and may carry `changedFields`, the list of `event` field names An intends to change: `title`, `description`, `kind`, `visibility`, `zoneId`, `reserveZone`, `startsAt` and `endsAt`. Fields of `event` outside the list only show the values at the time of the proposal. On confirmation the client submits only the listed fields and the fields the member edited by hand (clearing `zoneId` also sends `reserveZone`), so an old value never overwrites a newer change to another field. An empty list means An changes nothing. A missing `changedFields` on an `update` means the sender did not say which fields change (an older World), not that nothing changes and not that every field changes: the client does not submit the proposal and asks the member to have An prepare it again. For `create`, `cancel` and `rsvp` the field is omitted and ignored.

## Change history

- 26/12/2026 — `PROTOCOL_VERSION = 8`: `title` and `hostId` of a live event become nullable (`ActiveMeetup`), a breaking change under §14.
- 23/12/2026 — `PROTOCOL_VERSION = 7`: `Recording.sizeBytes` becomes nullable, a breaking change under §14.
- 23/12/2026 — §11a: resume live consent requests and newcomer offers after `space:snapshot`; confirm all decliner removals before Egress with a 10-second bound; keep unconfirmed stops in `processing`; treat complete or limit-reached reports without positive file metrics as failed. No new protocol field or enum value, so `PROTOCOL_VERSION` stays 7.
- 21/12/2026 — Split NPC roles, tools and private interaction state (#485).
- 15/12/2026 — Added NPC interactions (#459).

| Version | Date | Content |
|---|---|---|
| 1 | 17/10/2026 | First version |
| 2 | 20/10/2026 | §2 exception for frames > 16 KB; §3 intent expiry 300 ms; §8 at most 3 requests to enter every 5 minutes per zone (approved by the project owner, see `_decisions.md`) |
| 3 | 02/12/2026 | §3 walking speed 5 tiles/second = 160 px/second (approved by the project owner, see `_decisions.md`) |
| 4 | 02/12/2026 | §2 records `PROTOCOL_VERSION = 3` (2 is tick-tagged movement, 3 is the three-layer `Look`). `Look` in `space:snapshot`, `avatar:joined`, `avatar:look_changed` changed from eight catalog-key layers to `{ body: { itemKey }, outfit: { itemKey, variant }, hair: { itemKey, variant } \| null }` (`13-avatar.md` §6; approved by the project owner, see `_decisions.md`) |
| 5 | 03/12/2026 | §6: `space:snapshot` gains the optional field `zoneAccess` (the `zoneId`s the receiver may enter) and the message `zone:access_changed` is added, so the client predicts entry into `private` zones and door opening correctly. Adding an optional field and a new message, so `PROTOCOL_VERSION` stays 3 (§14; approved by the project owner, see `_decisions.md`) |
| 6 | 03/12/2026 | §6, §13: world receives BusEvent `zone.configured` and, when `accessChanged`, sends `zone:access_changed` to connected people whose list changed (no schema change; this was already part of the event's contract, see `_decisions.md`) |
| 7 | 03/12/2026 | §8 losing access does not move a person out; §10 who may stop a shared rhythm follows `02-domain.md` §2.1; §11 radio and projector state lives in `space_items.state` (approved by the project owner, see `_decisions.md`) |
| 8 | 07/12/2026 | §8 Media: the token lives 10 minutes; the server removes the participant from the media room on leaving a zone or losing membership (approved by the project owner, see `_decisions.md`) |
| 9 | 07/12/2026 | §8 Renaming: the zone mode cannot change, `media:revoked.reason` loses `mode_changed`; no `PROTOCOL_VERSION` bump because the value was never sent (decided by the project owner, see `_decisions.md`) |
| 10 | 08/12/2026 | Decided, not implemented yet: avatars gain `elevation` (`12-world.md` §3.2) in `space:snapshot`, `avatar:joined` and `avatars:delta`; building it changes the delta format, so `PROTOCOL_VERSION` is bumped then (§14) |
| 11 | 08/12/2026 | Built row 10: `PROTOCOL_VERSION = 4`. `Avatar` (in `space:snapshot` and `avatar:joined`) gains `elevation`; the `avatars:delta` tuples become `[shortId, x, y, elevation, state]` and `[shortId, qx, qy, elevation, state]` (§3, §14) |
| 12 | 12/12/2026 | §10 joining a shared rhythm starts a focus session when there is none (it said the two were independent); removes the contradiction with `02-domain.md` §4.2 and `11-screens.md` L7 (decided by the project owner, see `_decisions.md`) |
| 13 | 12/12/2026 | §9 `mentions` on chat send, message, history and `chat.sent`; optional send field defaults to `[]`, so `PROTOCOL_VERSION` stays 4 (decided by the project owner, see `_decisions.md`) |
| 14 | 12/12/2026 | §9 adds `mentionAll` to chat send, messages, history and `chat.sent`; optional send field defaults to `false`, so `PROTOCOL_VERSION` stays 4 (project owner requested, see `_decisions.md`) |
| 15 | 12/12/2026 | Adds `avatar:unstuck`: a rate-limited, server-selected lobby spawn request that uses normal zone exit handling; additive message, so `PROTOCOL_VERSION` stays 4 (project owner requested, see `_decisions.md`) |
| 16 | 12/12/2026 | §8: Owner/Admin no longer walk straight into a locked zone; `via: admin` is retained only for old rows (project owner decided, see `_decisions.md`) |
| 17 | 12/12/2026 | §6 and §8: `zone:unlock` accepts optional `zoneId` for outside Owner/Admin unlock; omission keeps current-zone behavior (coordinator decided, see `_decisions.md`) |
| 18 | 12/12/2026 | §8: `zone:unlocked.reason` adds `no_unlocker` when occupants remain but none can unlock; empty zones continue to use `emptied`; additive enum value, so `PROTOCOL_VERSION` stays 4 (project owner decided, see `_decisions.md`) |
| 19 | 12/12/2026 | §10a table tennis: manual serve; after 5 seconds the server serves with `spin = 0`; timed smash, spin, ball height with one bounce, and rally (#329, project owner approved, see `_decisions.md`) |
| 20 | 13/12/2026 | §2 and §10a: `PROTOCOL_VERSION = 5` because serve behavior changes from a one-second automatic countdown to a manual swing or a five-second automatic serve with `spin = 0`, and `TableTennisMatch` gains required `ball.z`, `ball.spin`, `rally`, `lastShot`, `lastBounce` and per-seat `swingSeq` fields; breaking change under §14 (approved design, see `_decisions.md`) |
| 21 | 12/12/2026 | §6, §8 and §11a: the recorder (F-MED-11): `recorder:request`, `recorder:consent`, `recorder:stop`, `recorder:consent_requested`, `recorder:state`, `zone:blocked.reason` `recording`, optional `recorders` in `space:snapshot`, BusEvents `recording.started`, `recording.stopped`, `recording.egress_ended` (project owner approved, see `_decisions.md`) |
| 22 | 13/12/2026 | §11a: the recorder maximum duration changes from 12 hours to 2 hours, leaving margin under LiveKit Cloud's default 3-hour egress output limit (#340; project owner decided, see `_decisions.md`) |
| 23 | 12/12/2026 | §11 and §13 add `notification.push_requested` for push-only delivery with stable browser notification ids (approved by the project owner, see `_decisions.md`) |
| 24 | 13/12/2026 | §6 and §7: `emote:send` is limited to 1 per second (F-WLD-12) and `emoteKey` must be one of the six keys of 13-avatar §2 (project owner decided, see `_decisions.md`) |
| 25 | 13/12/2026 | §6 and §10a add read-only table tennis spectating with player display names (#430). New message types only, so `PROTOCOL_VERSION` stays 5 under §14. |
| 26 | 13/12/2026 | §11 and §13: private radio playlist changes and revision in radio state (#322, approved by the project owner) |
| 27 | 13/12/2026 | §13 defines recoverable publication for manual fund wallet changes and fund level increases (project owner approved, see `_decisions.md`) |
| 28 | 13/12/2026 | §9: `chat:send` can attach a checked image in the `space` channel with an empty `text`; `zone` and `dm` attachments stay `unavailable` (#433, project owner approved, see `_decisions.md`) |
| 29 | 13/12/2026 | §7: add an ephemeral room-scoped map ping (issue #401, project owner approved, see `_decisions.md`). Additive messages, no protocol version bump. |
| 30 | 14/12/2026 | §9 defines private Room and DM images, with one message, fixed send-time audience and current read authorization (owner decided in #434) |
| 31 | 14/12/2026 | §11a adds `limit_reached` for playable MP4s when LiveKit stops early (#340). The two-hour `time_limit` stays in force. A new value in `recorder:state.reason`, `recording.stopped.reason` and `recording.egress_ended.outcome`, so `PROTOCOL_VERSION` stays 5 (project owner decided, see `_decisions.md`) |
| 32 | 14/12/2026 | §13: the api publishes `chat.removed` after a chat message is deleted over REST; world turns it into `chat:removed` (§9); describes the event behind the existing delete flow, so `PROTOCOL_VERSION` stays 5 (#279) |
| 33 | 14/12/2026 | §11 additive radio control intents and playback anchors (F-GAM-10, owner approved, see `_decisions.md`) |
| 34 | 14/12/2026 | §4 and §7: a map ping also works in the lobby; `map_ping:shown.zoneId` is nullable and the audience is the avatars standing in the lobby (project owner decided, see `_decisions.md`) |
| 35 | 14/12/2026 | Direct Radio track selection (F-GAM-10, project owner, see `_decisions.md`) |
| 36 | 14/12/2026 | §9 changes chat attachments from one image ID to ordered lists of up to five. Realtime message fields change type, so `PROTOCOL_VERSION = 6` under §14; `chat.sent` moves to envelope version 2 under §13 (project owner approved, see `_decisions.md`) |
| 37 | 15/12/2026 | §6, §11 and §13 add live meetup RSVP counts through `meetup.rsvp_changed` → `meetup:rsvp_changed`; the new realtime message is additive, so `PROTOCOL_VERSION` stays 6 under §14 (project owner approved, see `_decisions.md`) |
| 38 | 15/12/2026 | §11a clarifies consent, host eligibility, provider reports, recovery and stop failures (owner approval on #340, see `_decisions.md`). |
| 39 | 15/12/2026 | §4 and §9 add `table_tennis:tables_changed` so the prompt can offer “Xem trận” (project owner, see `_decisions.md`). |
| 40 | 15/12/2026 | §2: the focus session survives an unintentional disconnection for 2 minutes while the avatar, zone and pending request keep the 30 second grace (project owner decided, see `_decisions.md`) |
| 41 | 15/12/2026 | §8 Media: the client joins `space-{spaceId}` only while someone is near, `zone-{zoneId}` only with someone else in the zone or a recording, leaves 30 seconds after that stops and leaves when idle (10 minutes visible, 2 minutes hidden), to save LiveKit minutes; no message changes, so `PROTOCOL_VERSION` stays 6 (project owner decided, see `_decisions.md`) |
| 42 | 15/12/2026 | §6, §8 Media: a room is joined only when someone in the group has the microphone, camera or screen share on; adds `media:set_publishing`, `media:publishing_changed` and the optional `Avatar.publishing`, additive, so `PROTOCOL_VERSION` stays 6 (project owner decided, see `_decisions.md`) |
| 43 | 21/12/2026 | §11a: a refusal moves the person just outside the zone instead of cancelling, no answer within 60 seconds counts as consent, only real people count (optional `Avatar.human`), a new end reason `requester_left`, the speaker-view recording layout page and the egress check. `Recording.sizeBytes` becomes nullable, a breaking change, so `PROTOCOL_VERSION` becomes 7 (project owner decided on #482, see `_decisions.md`) |
| 44 | 23/12/2026 | §11a: resend still-valid consent requests and newcomer offers after a reconnect snapshot; confirm each decliner's removal from the LiveKit zone room within 10 seconds before starting Egress, otherwise finish with `failed`; keep an Egress whose stop is unconfirmed discoverable as `processing`; treat a complete or limit-reached result without positive file metrics as `failed`. No contract change, so `PROTOCOL_VERSION` stays 7 (project owner decided, see `_decisions.md`) |
| 45 | 23/12/2026 | §11a: the recording layout holds its current speaker for 1.5 seconds before switching to a new loudest speaker (project owner approved with the speaker view demo, see `_decisions.md`) |
| 46 | 24/12/2026 | §6 and §11 document the detail-free `meetup:changed` invalidation for F-CAL-01; clients reload authorized meetup data over REST. Additive under §14, so `PROTOCOL_VERSION` stays 7. |
| 47 | 26/12/2026 | NPC interactions: defines the optional `changedFields` of a calendar proposal (which `event` fields an `update` changes, and what a missing value means). Additive under §14, so `PROTOCOL_VERSION` stays 7. |
| 48 | 27/12/2026 | §6: `meetup:starting` also goes to invitees who have not answered, matching 02-domain §4.4 (project owner decided, see `_decisions.md`) |
| 49 | 26/12/2026 | §6, §8 and §11: people without `meetup.view` get a live `invited` event with `title` and `hostId` null in `space:snapshot`, `zone:entered` and `meetup:started`. Two required fields change type, so `PROTOCOL_VERSION` becomes 8 (project owner review on #518, see `_decisions.md`) |
| 50 | 27/12/2026 | §13 adds the BusEvent `focus.check_requested` from world, so that worker can notify and push the focus check-in (project owner approved, see `_decisions.md`) |
| 51 | 27/12/2026 | §10 removes automatic microphone behavior at shared rhythm breaks; no realtime message changes, so `PROTOCOL_VERSION` stays 8 (project owner decision, see `_decisions.md`) |
| 52 | 27/12/2026 | §13: api publishes `join.requested` and `join.resolved` for requests to join an `approval` xóm (#124); new BusEvents only, so `PROTOCOL_VERSION` stays 8 |
| 53 | 27/12/2026 | §10a: swings in the first 600 ms of a serve are ignored (project owner reported accidental serves; see `_decisions.md`) |
| 54 | 27/12/2026 | §6 and §8 add `media:mute_member` and `media:muted` for F-MED-12; additive, so `PROTOCOL_VERSION` stays 8 (project owner decision, see `_decisions.md`) |
