# apps/world

Purpose: the realtime process. It holds every space that has people in it, runs the simulation at 15 Hz over one WebSocket server (`Bun.serve`), and writes the facts the simulation produces to Postgres in batches. The rules live in `packages/core/src/sim` (`SpaceSim`); this app only handles sockets, timers and I/O. Spec: `spec/04-realtime.md`, `spec/03-architecture.md` §2 and §5, `spec/06-data.md`.

## Files

| File | Responsibility |
| --- | --- |
| `main.ts` | Process entry point: loads config, opens the DB, creates the event bus, user topic, media provider and zone recorder, starts the world, and handles SIGINT/SIGTERM with `shutdown`. |
| `server.ts` | `startWorld`: the HTTP/WebSocket shell (`/health`, `/ws`), the frame pipeline, close handling, the tick loop, the housekeeping pass, and `shutdown`. |
| `space-registry.ts` | `SpaceRuntimes`: one in-memory `SpaceSim` per space with people in it, its live connections, routes DMs through the Redis user topic and focus messages to all local tabs, persists shared rhythms through `ZoneRhythmStore`, keeps runtimes alive while focus sessions are active, and hands the sim's `RecordingFact`s to `zone-recorder.ts` instead of the fact queue. |
| `media-grants.ts` | `createMediaGrants`: turns the sim's `Outgoing` messages into media messages (`media:granted` after `space:snapshot` and after `zone:entered`, `media:revoked left_zone` after `zone:left`) and answers `media:renew`. It signs only through `signMediaGrant` from `@xom/services`, after any pending removal of that (user, room), and drops a token if a removal was asked while signing. |
| `media-removals.ts` | `createMediaRemovals`: removes a user from a media room through `removeFromMediaRoom`, on `zone:left` and when membership is lost. Removals of one (user, room) run in order, and every call, retries included, takes its revoke cutoff from the second it is made (LiveKit rejects one more than 60 s from its time). A failed one is retried once at once, then in the background with full jitter (`fullJitterDelay`, base 500 ms, cap 30 s) until it succeeds, a newer removal replaces it, or a grant for the same (user, room) is sent; it is logged at the 1st, 2nd, 4th, 8th... failure. A grant waits only for a call already in flight and for the revoke cutoff second, never for the backoff; retries pause while it is being signed. Retries are in memory and are dropped at `shutdown`. A zone room is removed again after `FactWriter` has written `zone_left` (REST `media-tokens` trusts the open visit until then), unless the user is back in the zone. |
| `connection.ts` | `Conn` (one WebSocket = one tab of one person in one space) and its state machine. |
| `message-handler.ts` | Handles decoded client messages: `connection:ping`, `space:join`, `space:leave`, `media:renew`, `recorder:request` (reads the recorder item and whether the asker hosts a live event from the database, then calls `SpaceSim.requestRecording`; `unavailable` when no `Recorder` is configured), global focus replacement and routing of `focus:stop`/`focus:confirm` to the owning space, the unimplemented list (`item:set_state`, `thanks:send`), the DM check, and the dedup replay. |
| `map-ping.ts` | Validates the sender and point, limits map pings per joined user, and sends a three-second marker to joined room occupants. |
| `user-topic-connections.ts` | Subscribes to `pubsub:user:{userId}` while at least one local connection for that user is open. One topic callback delivers user messages to every local tab; the last close stops the subscription. |
| `notification-sync.ts` | Consumes `notification.created` in the shared `world` group, queries unread count through `packages/services`, and publishes `notification:created` to the user's topic. |
| `meetup-reminder-sync.ts` | Reacts to `meetup.reminded` at most 60 seconds old: reloads the event and sends `meetup:starting` to the joined tabs of the listed users in that space. A cancelled or moved event sends nothing. |
| `presence-writer.ts` | Writes each joined connection's per-space `Presence` to `PresenceStore`, refreshes every 30 seconds, and removes the field on disconnect. |
| `rate-limit.ts` | `ConnectionLimiter`: per-connection sliding-window limits from each message's `rate`, plus the invalid-frame counter. |
| `dedup.ts` | `DedupCache`: remembers `message:acked` per (user, clientMsgId) so a resent message gets the old ack. |
| `tick-scheduler.ts` | Drift-free 15 Hz timer; see "Tick and input flow" below. |
| `membership.ts` | Periodic re-check that connected people are still members and not banned. |
| `member-eviction.ts` | Reacts to the `member.left` BusEvent by closing the affected connections. |
| `zone-settings-sync.ts` | Reacts to every `zone.configured` BusEvent: reloads the zone row (so duplicate or late events apply the current values) and calls `SpaceSim.configureZone`, which sends `zone:configured` to the space. Waits for a room that is still loading. |
| `zone-access-sync.ts` | Reacts to the `zone.configured` BusEvent with `accessChanged`: reloads `zone_access` of the connected users of that space and calls `SpaceSim.setZoneAccess`, which sends `zone:access_changed` to the users whose list changed. |
| `zone-reservation-sync.ts` | Reacts to the `meetup.created`, `meetup.updated`, `meetup.cancelled` and `meetup.rsvp_changed` BusEvents (an answer changes who holds the event pass of a `members` event): reloads the reservations of an open space with `loadZoneReservations` and hands them to `SpaceSim.setReservations`. Reloads of one space run one after another (`serial-queue.ts`), so an older result never replaces a newer one, and duplicate events only repeat the load. `space-registry.ts` loads the first list before anyone joins. `SpaceSim` starts and ends each reservation on the tick clock and sends `meetup:started` and `meetup:ended`; World does not publish or wait for `meetup.started` and `meetup.ended`. |
| `privacy-sync.ts` | Reacts to the `privacy.changed` BusEvent: waits for the user's joins in progress, reloads the stored setting and calls `SpaceSim.setShowFocusing` in every space where the user has an avatar. |
| `look-sync.ts` | Reacts to the `look.changed` BusEvent: waits for the user's joins in progress, reloads the stored look (so duplicate or late events apply the current value) and calls `SpaceSim.setLook` in every space where the user has an avatar, which sends `avatar:look_changed` to the space. |
| `fact-writer.ts` | `FactWriter`: an in-memory queue of facts flushed to Postgres in batches. |
| `zone-left-publisher.ts` | Publishes `zone.left` from committed visits and clears the pending flag after publish succeeds. The next flush or World restart retries pending visits with the same BusEvent ID. Postgres writes continue while a publication is in flight. |
| `space-registry.ts` and `message-handler.ts` | Snapshots read the current SpaceLevel. Each connection receives only increases beyond its last snapshot or notification. Worker level BusEvents are forwarded in the per-instance subscription. |
| `chat-removal-sync.ts` | Routes `chat.removed` (a message deleted over REST) as `chat:removed`: a DM to the joined connections of both people on this process; a space or zone message through `SpaceSim.removeChat`, which drops it from the cached zone history and sends `chat:removed` to the whole space, because people who left the zone may still show it. Duplicate deliveries only repeat an idempotent removal. |
| `server.ts` and `message-handler.ts` | Resolve committed furniture purchases against the space and ledger entry before sending `item:placed`. Joining refreshes placed purchases before the snapshot. `SpaceSim` adds each placed item once, even when an EventBus delivery overlaps a join. Stored purchases stay off the map. |
| `wallet-sync.ts` | Routes `wallet.changed` as `wallet:changed` to the user's joined connections across spaces or all joined connections in the fund's space, using the wallet owner ID. Remembers handled BusEvent IDs in memory for the activity stream's retention period so redelivery does not repeat the notification. |
| `zone-recorder.ts` | `createZoneRecorder`: runs the recording work that `SpaceSim` asks for (`RecordingFact`s) | The simulation only decides; this file does the I/O, one task at a time per recorder (`serial-queue.ts`). `recording_requested` inserts the `pending` row. `recording_cancelled` sets `cancelled` with the reason. `recording_start_requested` calls `Recorder.startZoneRecording` for media room `zone-{zoneId}` and the object key `spaces/{spaceId}/recordings/{recordingId}.mp4`, stores `recording`, `started_at` and `egress_id`, then `SpaceSim.recordingStarted` sends the REC light and `recording.started` is published; if the egress does not start or cannot be stored, the row is `failed` and the space gets `recorder:state` with reason `failed`. `recording_stop_requested` calls `Recorder.stop` (3 attempts, full jitter), sets `processing`, `ended_at` and `end_reason`, sends `recorder:state {recording: null, reason}` and publishes `recording.stopped`. Messages are sent after the database write and before the bus publish. At startup `recoverStale` closes what a previous run left (no zone survives a restart, so `pending` rows become `cancelled` with `expired` and `recording` rows are stopped with `emptied`). |
| `recording-egress-sync.ts` | `createRecordingEgressFinisher`, `createRecordingEgressSync`: reacts to the `recording.egress_ended` BusEvent | Runs in the shared `world` group (with `notification.created`; one subscription handles both types because consumers of one group split the events). It finishes the row through `finishRecordingEgress` in the same per-recorder queue as the start and stop, so a report never overtakes them. When LiveKit ended a recording that was still `recording` (`limit_reached`, or `failed`) it sends `recorder:state {recording: null, reason}` and publishes `recording.stopped` with `byUserId: null`; after a stop by World the stop reason stays and the report only finishes the file. The egress check reuses the same finisher. |
| `recording-egress-check.ts` | `createRecordingEgressCheck`: finishes recordings whose webhook was missed | Scans processing rows once at startup, then runs once a minute while any processing row exists (`RECORDING_EGRESS_CHECK_EVERY_MS`). Asks `Recorder.getEgressStatus` about every processing row whose `ended_at` is more than 2 minutes old (`RECORDING_EGRESS_CHECK_AFTER_MS`), skips an egress still `active`, and finishes the rest through `egressEndedData` and the finisher. A failed check logs only the recording and egress ids and is tried again on the next run. A scan that finds no processing rows stops the timer. |
| `recording-bus.ts` | `createRecordingBusPublisher`, `recordingBusEventId` | Publishes `recording.started` and `recording.stopped` after the database write, with up to 3 attempts and deduplication. The `busEventId` is a UUIDv7-shaped SHA-256 of the type and the recording id, so a retry or a restart repeats the same id, and it never equals the recording id that api uses for `recording.egress_ended` (the bus deduplicates by `busEventId` across types). |
| `bus-publish.ts` | `publishWithRetry`, `BusRetryOptions` | Publish with deduplication, up to 3 attempts with full jitter (base 100 ms, cap 500 ms); the failure is logged after the last attempt. Used by `focus-bus.ts` and `recording-bus.ts`. |
| `serial-queue.ts` | `createSerialQueue` | Runs the tasks of one key one after another and the tasks of different keys at the same time; a failing task does not block the next. |
| `focus-bus.ts` | Emits `focus.started` and `focus.ended` BusEvents after `FactWriter` commits a batch, each with up to 3 deduplicated attempts under one `busEventId`, and publishes `focus.ended` after stale-session recovery. |
| `logger.ts` | `Logger` port and the console logger (prefix `[world]`). |
| `config/` | Startup configuration (`README.md` in that folder). |

## Tick and input flow

1. Client frames are MessagePack. `server.ts` `onFrame` drops text frames (close 1003), decodes, counts invalid frames, applies the per-type rate limit, and only then calls `handleMessage`. Messages from one connection run one at a time (`run` queues on `conn.tail`), so their order is kept.
2. `avatar:move {tick, dx, dy, dir?}` reaches `SpaceSim.move`. An input is stored under its label `tick` only if the label is still ahead:
   - label `<=` the last processed tick: dropped and counted in `late` (no error sent);
   - label more than `MAX_INPUT_AHEAD_TICKS` (16) ahead: silently dropped, not counted;
   - otherwise kept. A second input with the same label replaces the first.
   `slackMs` is recorded as the scheduled run time of that tick minus the arrival time.
3. `tickOnce` runs every 1/15 s (`TICK_MS` ≈ 66.67 ms). `SpaceSim.tick` increments the tick number, applies the input labelled with that number (later arrivals win), and deletes older labels. An intent older than `INTENT_TTL_TICKS` (4) expires, so the avatar stops when input stops (a dropped connection stops itself). Then it moves one step, resolves zones and doors, and emits one `avatars:delta` with the changed avatars only.
4. `connection:ping` is answered at once by `message-handler.ts`, with `connection:pong {clientT, t, tick, late, slackMs?}`. `late` is cumulative for the avatar since join. `slackMs` is the smallest slack seen since the previous pong, then reset (absent if there was no input).
5. `tick-scheduler.ts` sets tick `n` to run at `start + n × TICK_MS`, measured from the start time and not from the previous run, so it does not drift. If a run is more than `MAX_LATE_TICKS` (5) ticks late, the start time is reset and the ticks are not caught up.
6. Every second, `tickOnce` also closes connections that did not join within `JOIN_TIMEOUT_MS` or were silent for `IDLE_TIMEOUT_MS`, disposes idle spaces, and sweeps the dedup cache. Membership is re-checked every `MEMBERSHIP_RECHECK_MS` (30 s) off the tick, never awaited by it.
7. Facts from the sim (zone visits, chat) are queued in `FactWriter` and flushed every `FLUSH_INTERVAL_MS` (500 ms), or early at 200 pending. The tick never waits for the database.

The client side of this flow (prediction, the lead controller that decides how far ahead to run) is in `packages/core/src/sim` and `apps/web`; it is not part of this app.

## Close and eviction

- `closeConn` sends `connection:closing {reason, retryable}` and then closes the socket with the code from `CLOSE_CODES` in `server.ts`.
- An unplanned disconnect keeps the avatar for `GRACE_MS` (30 s, inside `SpaceSim`). A replaced tab (second tab, same space) or an explicit `space:leave` does not.
- Losing membership (`member.left`, or the periodic re-check) removes the user from `space-{spaceId}` and from the zone room, even with no socket left. An ordinary disconnect or `space:leave` removes nothing beyond what `zone:left` does.
- `member.left` events are handled only if they are at most `MEMBER_LEFT_MAX_AGE_MS` (60 s) old. Each world instance has its own consumer group, `world:<instance>`, so every instance sees every event.
- A DM is published to each participant's `UserTopic`. Every world process subscribed for that user delivers the existing `chat:message` to its local tabs. The topic callback is the only local DM delivery path.
- A `notification.created` BusEvent is consumed once in the shared `world` group. Its realtime `notification:created` is published to `UserTopic`, which fans it out to each world process with local connections for that user.

## Recorder

- Spec: `spec/04-realtime.md` §11a. `SpaceSim` (`packages/core/src/sim/recorder`) keeps the consent state and the newcomer gate; `space-registry.ts` hands its `RecordingFact`s to `zone-recorder.ts` instead of the `FactWriter`. `shutdown` runs one more tick after everyone left so a running recording is stopped with `emptied` before the process exits.
- The `Recorder` comes from `createRecorder(process.env)` in `main.ts` (LiveKit Egress writing to R2 with `LIVEKIT_*` and `OBJECT_STORE=r2`, or the fake with `OBJECT_STORE=disk`). `startWorld` without a `recorder` rejects `recorder:request` with `unavailable`.
- A member counts as hosting an event only during an uncancelled, nonrecurring meetup they host in that zone (`packages/services/src/media/README.md`).
- Not built: the fund check and charge of `spec/02` §3 (project owner decision, spec/04 §11a).
- `recording.egress_ended` with outcome `complete` for a row that is still `recording` is ignored and logged (spec/04 §11a).

## Known gaps

- Dedup is in memory; it must move to Redis before more than one world process runs (spec/04 §4).
- `media:revoked` with `removed` and `expired` is not sent yet (a stage zone never grants `canPublish` because nothing records who is on stage). A connection that resumes inside a zone gets the space grant again but no new zone grant until the client sends `media:renew`.
- Chat `fileIds` are checked individually against the sender and xóm before world accepts the message. Private `chatImageIds` are checked and bound individually to the verified send-time audience before delivery.

## Testing

`test/tick-scheduler.test.ts` (no database) covers the schedule. `test/world.test.ts`, `test/member-left.test.ts` and `test/zone-access.test.ts` run the real server against Postgres and a real `Bun.serve` on port 0 (see `test/README.md`).

## Performance measurements (27/12/2026)

One-off runs at commit `51b29208`, recorded for the course report. The spec (`spec/01-product.md`) asks for a k6 run; these used a temporary Bun script, so the k6 run is still to be done.

### Local setup

One Apple silicon machine (11 cores, 18 GB) ran everything: API and world with `APP_ENV=dev`, in-memory EventBus, presence and rate limiter (no Redis), PostgreSQL 17 in Docker, web from `next build` + `next start`, and the load generator itself. There is no real network between them.

### Position latency and load

Latency is the time from a sender's first `avatar:move` in a new direction until an observer receives an `avatars:delta` with a changed position. Load: 200 connections, 4 spaces of 50, all walking; the probe pair stayed in one of those spaces for 90 s.

| Run | Samples | p50 | p95 | Target |
|---|---|---|---|---|
| 2 users, idle server | 50 | 25 ms | 65 ms | p95 < 150 ms |
| 200 connections | 166 | 30 ms | 66 ms | p95 < 150 ms |

Under load: 200 of 200 connections stayed open, 15 deltas per second per client, world process CPU 15% average and 28% peak (percent of one core), peak RSS 161 MB, `space:snapshot` after socket creation p95 8 ms. The server rejected 650 messages with `rate_limited` over the run: the bots sent moves on a fixed 15 Hz timer.

### Space load in the browser

Headless Chrome, signed in, cache disabled, from navigation until the space toolbar is visible (includes clicking "Vào xóm" when the pre-join screen appears). 10 runs each.

| Network | p50 | p95 | Target |
|---|---|---|---|
| Unthrottled | 558 ms | 579 ms | < 5 s |
| 9 Mbps down, 3 Mbps up, 100 ms latency | 2915 ms | 2932 ms | < 5 s |

Chrome throttling does not delay WebSocket frames, so the throttled figure is slightly optimistic.

### Production (read-only checks)

| Check | Result |
|---|---|
| `/health` of web, api, world, collab | all 200 |
| API `/v1/health`, 60 requests | p50 133 ms, p95 220 ms |
| Lighthouse 12 on `/login`, mobile | performance 67, accessibility 100, best practices 96, SEO 100, FCP 2.4 s, LCP 4.3 s, TBT 120 ms |
| Lighthouse 12 on `/login`, desktop | performance 98, accessibility 100, best practices 96, LCP 1.1 s, TBT 0 ms |
| Response headers of `/login` | no `Content-Security-Policy`, `Strict-Transport-Security` or `X-Frame-Options` |
| `bun audit` | 16 advisories: 10 high, 5 moderate, 1 low |

Not measured: position latency and load against production.
