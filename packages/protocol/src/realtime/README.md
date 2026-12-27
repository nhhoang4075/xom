# src/realtime

Purpose: every WebSocket message between the client and `apps/world` (MessagePack frames, discriminated by `type`). `index.ts` builds the `ClientMessage` and `ServerMessage` unions from the `defineMessage` calls in the other files. Messages are described in spec/04-realtime.md; this README only keeps what the code does not say.

Current contract: `PROTOCOL_VERSION = 8` (`connection.ts`), with tick-tagged moves (spec/04 §3, §14), the three-layer `Look` (spec/13 §6), avatar `elevation` (spec/12 §3.2) in `Avatar` and both `avatars:delta` tuples (`[shortId, x, y, elevation, state]`), chat image lists capped at five IDs (spec/04 §9), and required table-tennis state fields `ball.z`, `ball.spin`, `rally`, `lastShot`, `lastBounce` and per-seat `swingSeq` (spec/04 §10a), and live events whose `title` and `hostId` are null for people who may not view them (`ActiveMeetup`, spec/04 §11). A table-tennis serve starts from `table_tennis:swing` or automatically after five seconds with `spin = 0`. A `space:join` with another version is rejected with `protocol_mismatch`.

## Files and messages

| File | Messages (type) |
|---|---|
| `connection.ts` | `connection:ping`, `connection:pong`, `connection:closing`, `message:acked`, `message:rejected` (plus `PROTOCOL_VERSION`) |
| `world.ts` | `space:join`, `space:leave`, `space:snapshot`, `avatar:move`, `avatars:delta`, `avatar:joined`, `avatar:left`, `avatar:look_changed`, `camera:view`, `presence:set`, `presence:changed`, `emote:send`, `emote:shown`, `map_ping:send`, `map_ping:shown` |
| `zone.ts` | `zone:entered`, `zone:left`, `zone:blocked`, `zone:lock`, `zone:unlock`, `zone:locked`, `zone:unlocked`, `zone:access_changed`, `zone:knock`, `zone:cancel_knock`, `zone:knocked`, `zone:answer`, `zone:knock_answered`, `zone:configured`, `media:granted`, `media:renew`, `media:revoked`, `media:set_publishing`, `media:publishing_changed` |
| `media.ts` | `media:mute_member`, `media:muted` |
| `chat.ts` | `chat:send`, `chat:message`, `chat:history`, `chat:removed` |
| `focus.ts` | `focus:start`, `focus:stop`, `focus:started`, `focus:check`, `focus:confirm`, `focus:ended`, `rhythm:start`, `rhythm:stop`, `rhythm:join`, `rhythm:leave`, `rhythm:state` |
| `space-state.ts` | `item:placed`, `item:moved`, `item:removed`, `item:set_state`, `item:state_changed`, `area:unlocked`, `quest:progressed`, `space:level_changed`, `wallet:changed`, `files:changed`, `meetup:starting`, `meetup:started`, `meetup:changed`, `meetup:rsvp_changed`, `meetup:ended`, `thanks:send`, `thanks:given`, `notification:created` |
| `table-tennis.ts` | `table_tennis:join`, `table_tennis:aim`, `table_tennis:swing`, `table_tennis:leave`, `table_tennis:rematch`, `table_tennis:state`, `table_tennis:watch`, `table_tennis:unwatch`, `table_tennis:spectator_state`, `table_tennis:watch_ended` (plus `TABLE_TENNIS_MAX_SPECTATORS`, the field size, paddle width, winning score and `TABLE_TENNIS_SHOTS`) |
| `recorder.ts` | `recorder:request`, `recorder:consent`, `recorder:stop`, `recorder:consent_requested`, `recorder:state` (plus `RecorderRecording`, `RecorderState`, `RECORDING_CONSENT_MS` = 60 s, `RECORDING_MAX_MS` = 2 hours) |
| `define.ts` | `defineMessage`, `messageDefs`, `messageSchemaId`, `perSecond`, `ClientMsgId` |
| `index.ts` | the unions, `MessageOf`, `messageDefByType` |

Naming rule: `entity:verb`. Client-to-server types are imperatives (`move`, `send`, `start`); server-to-client types are past tense or state nouns (`joined`, `snapshot`, `delta`). The test `test/realtime.test.ts` enforces this with word lists.

## How a message is declared

- `defineMessage(type, shape, meta)` adds `type: z.literal(type)` to the shape, registers the schema as `messageSchemaId(type)` (for example `avatar:move` becomes `AvatarMoveMessage`) and pushes its metadata to `messageDefs`. `meta.summary` becomes the schema description in the contracts.
- `direction` is `c2s` or `s2c`. `ack: true` means the server answers with `message:acked` or `message:rejected` for the same `clientMsgId` (`ClientMsgId`, 8 to 64 characters).
- `rate` is per connection. `perSecond(n)` is `{ max: n, perMs: 1000 }`. For server-to-client messages `rate` is only the maximum the server sends (`avatars:delta` is capped at 15 per second).

## Rules that are easy to miss

- Recorder (spec/04 §11a): `recorder:state` goes to the whole space so everyone sees the REC light; `recorder:consent_requested` goes only to the people in the zone, or to one newcomer blocked with `zone:blocked {reason: recording, canKnock: false}`. `space:snapshot.recorders` lists the recorders that are waiting for consent or recording.

- Client positions are never sent. `avatar:move` sends a direction (`dx`, `dy` in -1..1) and the `tick` it targets; the world computes the position.
- `avatars:delta` is a hot path: rows are tuples (`[shortId, x, y, state]`, far rows `[shortId, qx, qy, state]`); it is encoded with `validate: false`.
- `chat:send` requires `toUserId` only for channel `dm` and forbids it for other channels; the client never sends `zoneId` for the zone channel (the server looks the zone up).
- `zone:knock_answered` with `accepted` gives the knocker a window (`passUntil`) to enter; after it expires the knock must be repeated.
- `focus:confirm` may also arrive through REST from a push notification; in that case the api publishes `focus.confirmed` on the bus instead.

## Rate limits (declared in code)

| Message | Limit | Source |
|---|---|---|
| `avatar:move` | 20 per second | `world.ts` |
| `camera:view` | 4 per second | `world.ts` |
| `emote:send` | 1 per second | `world.ts` |
| `map_ping:send` | 1 per second | `world.ts` |
| `chat:send` | 5 per 10 seconds | `chat.ts` |
| `focus:start` | 2 per 5 seconds | `focus.ts` |
| `media:mute_member` | 2 per 5 seconds | `media.ts` |
| `thanks:send` | 5 per minute | `space-state.ts` |
| `avatars:delta` (server to client) | at most 15 per second | `world.ts` |

Other messages have limits in their own `rate` field; read the definition, do not copy the numbers elsewhere.

## Testing

`test/realtime.test.ts` checks naming, the unions covering every message, one valid example per message, rejection of invalid examples, MessagePack round trips, the `avatars:delta` size budget and that world can answer invalid input with `message:rejected`.
