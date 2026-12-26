# World tests

Purpose: check the realtime server end to end and the tick timer on its own.

## Files

| File | What it checks | Database |
| --- | --- | --- |
| `tick-scheduler.test.ts` | `createTickScheduler`: tick `n` runs at `start + n × TICK_MS`; lateness does not accumulate; delay is `max(0, due − now)`; more than 5 ticks late resets the start instead of bursting; `stop` prevents further ticks. Uses a fake timer and clock. | none |
| `presence-writer.test.ts` | Presence is written on join and change, refreshed at 30 seconds, removed on disconnect, and timer cleanup is supported. Uses an in-memory store and fake clock. | none |
| `world.test.ts` | Real `startWorld` on `Bun.serve` port 0. Groups: health and `loadConfig`; zones written with the space; two members (snapshot, deltas, zone lock and knock); committed `zone.left` and publish retry, wallet audience and redelivery; upgrade security (single-use token, 401 cases, removed or banned member, Origin, token of another space); frames and abuse (oversized frame, `payload_too_large`, garbage bytes, pong `tick`/`late`/`slackMs`, text frames 1003, `not_joined`, protocol mismatch, join and silence timeouts, rate limit); clientMsgId dedup and zone visits; DMs and `notification:created` across two world processes sharing an in-memory UserTopic, unsubscribe after the last local connection, and blocked DM without publication; second tab and reconnect in grace; empty-space disposal and shutdown. | yes |
| `media.test.ts` | Real world server with the fake media provider: `media:granted` for the space right after the snapshot, for a zone after `zone:entered` and `chat:history`, `canPublish` false in `quiet` and `stage` zones, `media:revoked left_zone` to the leaver only, `media:renew` allowed for the own space and zone, refused (`forbidden`) for a zone the avatar is not in and another space's room, and limited to 1 per 10 s. Removal from rooms: on leaving a zone and on losing membership (also with no socket), none on a plain disconnect outside a zone, the next grant waits for a delayed removal, a failing removal does not block the next grant, a second removal after the visit is written but not after a re-entry. | yes |
| `rate-limit.test.ts` | `ConnectionLimiter` with the contract rate of `emote:send`: a second emote within 1 s is `limited` with the remaining delay, the next second is allowed, and two connections do not share a window (F-WLD-12). | no |
| `media-removals.test.ts` | A grant waits until the revoke cutoff second has started; capped backoff until success; a grant drops pending retries; retries pause while signing. | no |
| `zone-access.test.ts` | Real world server with an event bus: a `zone.configured` event with `accessChanged` reloads `zone_access` and sends `zone:access_changed` to the affected user; a rename reaches connected and later users, and a late event does not restore an old name. | yes |
| `look-changed.test.ts` | Real world server with an event bus: `updateMyLook` sends `avatar:look_changed` to every space where the user has an avatar and to no other, a later snapshot has the new look, and a user who is in no space sends nothing. | yes |
| `chat-removed.test.ts` | Real world server with an event bus: `deleteChatMessage` sends `chat:removed` to every connection of the message's space and none of another space, and a deleted DM reaches both people but not a bystander. | yes |
| `meetup-rsvp-sync.test.ts` | `meetup.rsvp_changed` sends `meetup:rsvp_changed` once to joined connections in the open space. | no |
| `npc-access.test.ts` | An NPC treats a zone held by a members or private event as reserved from its start to its end, from live messages and from the join snapshot. | no |
| `zone-reservation-sync.test.ts` | Reloads of one space run in order, so a slow older load cannot replace a newer one; a failed load rejects (the bus delivers again) and does not block the next; an event for a closed space loads nothing. | no |
| `zone-reservations.test.ts` | Real world server with an event bus: a reservation loaded when the space opens; `meetup:started` and `meetup:ended` on the clock; create, rename and cancel through the bus; a private event refusing a walking member with `zone:blocked` reason `reserved` while an invitee enters with `via: meetup_guest` and shows `in_meetup`; an edited invitee list; the generic form of a private event (snapshot, `meetup:started`, reconnect) for people who may not view it, with invitee edits and role changes while it is live. | yes |
| `recorder.test.ts` | Real world server with a `FakeRecorder` and an event bus: the join snapshot includes the built-in meeting room B recorder; ask, agree, the egress starting (`recorder:state` recording, `recording.started`), stop (`processing`, `recording.stopped`) and `recording.egress_ended` making the file `ready`; one refusal cancelling; a member who does not host a live event being refused and then allowed; a newcomer blocked with reason `recording` until they agree; the zone emptying (`emptied`) and two hours passing (`time_limit`); `limit_reached` keeping the file as `ready` and sending `recorder:state {recording: null, reason: limit_reached}`. | yes |
| `recording-bus.test.ts` | `recordingBusEventId` is a stable UUIDv7, different per type and recording and never the recording id; the published `recording.started` and `recording.stopped` match the contract; a retry after a lost response delivers once under the same `busEventId`. | none |
| `serial-queue.test.ts` | Tasks of one key run in order, different keys run together, a failing task does not block the next. | none |
| `member-left.test.ts` | A `member.left` BusEvent closes that user's connection in that space within 2 s, for each bus available (memory, and Redis when `TEST_REDIS_URL` is set). | yes |

## Setup

- Database: `world.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_world`, recreated on each run and dropped at the end. `member-left.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_evict`. `media.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_media`. `look-changed.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_look`. `chat-removed.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_chat_removed`. `recorder.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_recorder`. `zone-reservations.test.ts` uses `${TEST_DB_NAME ?? "xom_world_test"}_zone_reservations`.
- Admin connection: `TEST_DATABASE_ADMIN_URL` (default `postgres://localhost:5432/postgres`) is used to create and drop the databases.
- Time: a `FakeClock` drives game time. The tick is run by hand (`tickOnce`) and the timers are off (`timers: false`), so the suite does not sleep for game time. The only real waits are a few milliseconds for loopback frames.
- Ports: the server uses port 0 and reads the assigned port back, so no fixed port is used.
- Origin used by the tests: `http://web.test`.

`map-ping.test.ts` covers same-room routing, invalid points, cooldown across sockets, and expiry.
