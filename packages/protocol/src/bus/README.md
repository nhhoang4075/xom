# src/bus

Purpose: the internal events between services (EventBus on Redis Streams). Each event is declared with `defineBusEvent(type, producer, summary, shape, version?)`; `busEventDefs` lists them all for the AsyncAPI generator and for the tests. The spec is spec/04-realtime.md §13 and spec/03-architecture.md.

## Envelope and transport

- Stream: `BUS_STREAM = "bus:activity"`. Every service reads with its own consumer group (`worker`, `world`).
- Each entry has two fields: `type` (for cheap filtering) and `payload` (the JSON of the whole event). `toStreamFields` validates before encoding; `parseStreamFields` validates when reading.
- Encoding is JSON, not MessagePack, so non-TypeScript services can read it.
- Envelope: `{ busEventId, type, v, t, spaceId | null, data }`. `v` is `BUS_EVENT_VERSION` (1) unless a breaking event declares its own version, such as `chat.sent` (2). Raise the affected type only. `t` is the server clock in epoch ms.
- `busEventId` is a UUIDv7 and is the base idempotency key when the worker grants rewards.
- Type names are `entity.pastTense` (`focus.ended`, `reward.granted`). The test checks names are unique and in that form.

## Producers and consumers

Producers are `api`, `world`, `collab` and `worker` (`BUS_PRODUCERS`). Each event has one producer. The consumer column is the service that acts on it.

| Producer | Events (consumer) |
|---|---|
| world | `zone.entered`, `zone.left`, `focus.started`, `focus.ended`, `thanks.sent`, `chat.sent` (worker); `recording.started`, `recording.stopped` (no consumer yet) |
| collab | `collab.contributed` (worker) |
| api | `focus.confirmed` (world); `file.added`, `file.removed`, `file.pinned`, `file.unpinned` (world); `file.added`, `file.opened` (worker); `item.purchased`, `item.moved`, `item.removed`, `item.upgraded` (world); `zone.configured` (world); `member.joined` (worker); `member.updated`, `member.left`, `space.deleted`, `look.changed`, `privacy.changed`, `chat.removed` (world); `member.updated`, `member.left`, `space.deleted`, `meetup.updated` (collab); `post.created`, `comment.created`, `reaction.added`, `follow.created` (worker); `meetup.created`, `meetup.updated`, `meetup.cancelled` (worker; world reload signal); `meetup.rsvp_changed` (world); `vote.opened`, `vote.closed` (worker); `build.contributed` (worker); `recording.egress_ended` (world); `join.requested`, `join.resolved` (no consumer yet) |
| api and worker | `wallet.changed` (world) |
| worker | `gathering.ended` (worker); `meetup.started`, `meetup.reminded`, `meetup.ended` (world; `meetup.ended` also worker); `reward.granted` (worker); `quest.progressed`, `area.unlocked`, `space.level_changed` (world); `notification.created` (world and the notifier); `notification.push_requested` (the notifier for push-only delivery) |

## Rules that are easy to miss

- `zone.entered` and `zone.left` bracket a `ZoneVisit`; the worker uses them for gatherings and meetup attendance.
- `thanks.sent` is published by world only, because world knows who is in the same zone. The worker applies the reward law and the daily cap.
- `recording.egress_ended` is published by api from the LiveKit webhook, but world writes `recordings`: world sets the recording `ready` (with size and length) or `failed`.
- `chat.sent` carries character counts, validated `mentions` and `mentionAll`, not the message text.
- `wallet.changed` has two producers: api for purchases and fund contributions, worker for rewards. World forwards it as `wallet:changed`.
- `meetup.created` and `meetup.updated` make the worker schedule (or reschedule) the 10-minute reminder job.
- `notification.push_requested` carries a stable `pushDeliveryId` for push-only delivery when in-app notifications are disabled; the notifier maps it to the browser notification id.

## Testing

`test/bus.test.ts` checks name format and uniqueness, that the `BusEvent` union covers every definition, that each event has one example in `examples.ts`, and that every example round-trips through the Redis Stream fields.
