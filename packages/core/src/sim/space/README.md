# Space

Purpose: `SpaceSim` and what holds one space together: shared state types, the tick, snapshots, replies and spawn positions. Part of the pure simulation (see `../README.md`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `space-sim.ts` | `SpaceSim`, the only public class of the simulation | One instance per space that has people in it. It builds and privately owns the mutable `SimState`, delegates each public method to a function in the files below and re-exports the public constants and types of `sim-types.ts`. `SpaceSim` knows nothing about WebSocket. Out of its scope (done by `world`): `clientMsgId` dedup, per-connection rate limits (except chat), media grants, writing `zone_visits`/`chat_messages`, shared rhythm, focus sessions, items. |
| `space-sim.ts` (`placeItem`) | Adds a purchased item to a running space | Sends `item:placed`, gives the map the colliders of all purchased items (`purchasedItemShapes`) and moves avatars standing under the new item. Built-in items are already in the map data. |
| `sim-types.ts` | Constants, public types, internal records and `SimState` | Constants (spec/04 §2, §6, §8, §9): grace after an unplanned disconnect 30 s; knock allowed within 2 tiles of the zone and cancelled beyond 4 tiles; `zone:blocked` sent at most once per 2 s per zone; spawn jitter 2 tiles; media proximity on below 3 tiles and off above 3.6 tiles (hysteresis). Each function file declares the slice of `SimState` it needs with `Pick`. |
| `sim-replies.ts` | `emptyResult`, `toUser`, `ack`, `reject` | Builders of `SimResult` and of the `message:acked` / `message:rejected` replies. |
| `space-tick.ts` | One simulation tick | The order is part of the behaviour: grace expiry, knock expiry, doors, input and step per avatar, zone sync, far knock cancellation, `presence:changed`, `avatars:delta`. Reserved zones advance after the zone rhythms (`../zone/README.md`), then recordings (`../recorder/README.md`). |
| `space-snapshot.ts` | `space:snapshot` and the avatar DTO | Positions are rounded and never negative. The DTO carries the elevation. `recorders` lists the recorders that are pending or recording and is left out when there are none. |
| `spawn-position.ts` | Short ids and spawn position | A saved position keeps its elevation (default 0); one that is inside a wall, off the surfaces of its elevation, or occupied at that elevation is replaced by a free spawn at elevation 0. Spawn candidates are outside every zone and reject blocked, locked-area and ground-level occupied tiles. Returns `null` when no free spawn is available. Throws `space is full` when no short id is left. |

## Notes

- `avatars:delta` contains only avatars that changed in the tick, so a still avatar produces no delta.
- `SpaceSim.snapshot` carries `zoneAccess` (the zones the receiver may enter) and `setZoneAccess` sends `zone:access_changed` to that user when the list changes; `SpaceSimOptions.doorGates` and `doorHooks` let the host add gates and hooks.
- `SpaceSim.requestRecording` takes the recorder item that `world` read from the database, and `recordingStarted` and `finishRecording` are how `world` reports the egress back. `SimResult.facts` carries `RecordingFact`s, which `world` handles itself instead of writing them in the fact batch.
- Item state and purchases are not part of `SpaceSim`; `world` handles them.
