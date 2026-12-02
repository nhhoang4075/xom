# Simulation

Purpose: the realtime model of one space (SpaceSim): avatar movement, collision, zones, room locks, knocks, chat rate limits and presence. The same movement code runs on the server (`SpaceSim`, used by `apps/world`) and on the client (`AvatarPredictor`), so both compute the same positions. Nothing here does I/O, sets timers or reads the clock: callers pass `now` (epoch ms) and `random`, and each method returns messages to send (`Outgoing`) and facts to store (`SimFact`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `space-sim.ts` | `SpaceSim` | One instance per space that has people in it. Constants (spec/04 §2, §6, §8, §9): grace after an unplanned disconnect 30 s (the avatar leaves when it expires); knock allowed within 2 tiles of the zone and cancelled beyond 4 tiles; `zone:blocked` sent at most once per 2 s per zone; spawn jitter 2 tiles; media proximity on below 3 tiles and off above 3.6 tiles (hysteresis). `SpaceSim` knows nothing about WebSocket. Out of its scope (done by `world`): `clientMsgId` dedup, per-connection rate limits (except chat), media grants, writing `zone_visits`/`chat_messages`, shared rhythm, focus sessions, items. A saved position that is inside a wall or a zone the user cannot enter is replaced by a spawn. A new arrival cannot stack on someone who spawned earlier. Throws `space is full` when no short id is left. |
| `movement.ts` | Movement step, collision, zone gate | Simulation rate 15 ticks/s (spec/04 §3). Speed 5 tiles/s = 160 px/s; diagonals normalised; `STEP_PX` is the most an avatar moves per tick. Foot box 28 × 14 px (spec/12 §3): x − 14 .. x + 14, y − 14 .. y, the foot point is the bottom edge. The step moves x then y in 1 px sub-steps and stops at the first refused sub-step. Slip rule (spec/_decisions.md 04/11/2026, point 6): when a wall refuses a sub-step and a free position exists up to `SLIP_PX` (6 px) sideways, the avatar is pushed 1 px sideways instead (the push costs one sub-step of the tick's distance; at most 6 pushes per axis move). Zone refusals (locked, private) never push. Every position reached, pushed or not, passed `canStand`. An intent expires after 4 ticks without a fresh input (`INTENT_TTL_TICKS`); input more than 16 ticks ahead is dropped (`MAX_INPUT_AHEAD_TICKS`). A zone is entered only through the zone gate. `syncDoors`: a door is open while any foot point is inside one of its trigger shapes; doors with a `press` trigger are skipped. |
| `shapes.ts` | Collision geometry | Item data stores shapes relative to the item's bottom-left with y pointing up (spec/12 §4.3a). Simulation coordinates have origin top-left and y down, so shapes are placed once with `placeShape` and queried later. Boxes that only touch an edge do not overlap (`TOUCH_EPS`). Supports rectangles, circles and concave polygons (ray casting; `segmentCrossesBoxInterior` uses Liang-Barsky with strict bounds). |
| `map.ts` | `SimMap`, `createMap` | Plain-object map data from `grid.json` (`maps:build`, spec/12 §4.7). `rows` is `height` strings of `width` characters; `#` blocks, any other character is walkable. Zones are rectangles in tiles; two zones must not overlap. `createMap` throws when the rows have the wrong size, a zone is outside the map, or two zones overlap. An area stays blocked (its inside and its gates) until `unlockArea`. Doors start closed and only the `auto` trigger is handled in v1. Zones are rectangles only; polygon zones are not supported yet. |
| `prediction.ts` | `AvatarPredictor` | The client's own avatar moves at once and is reconciled with the server. If the server position differs by more than `SNAP_ERROR_PX` (one tile, 32 px), the avatar snaps; smaller errors fade out with time constant `CORRECTION_TAU_MS` (100 ms). Keeps at most 60 recorded ticks of input history (`MAX_HISTORY`). |
| `clock-sync.ts` | `ClockSync` | Estimates the server clock offset from pong samples (window of 4, smoothing gain 0.3) and the tick phase. A check runs at most 5 ticks; if more are due, it resyncs. |
| `lead-controller.ts` | `LeadController` | How many ticks ahead the client sends inputs: starts at 3, range 1 to 12. Goes up immediately when the server reports late inputs; goes down after 10 consecutive pongs with slack above 3 ticks. |
| `test-map.ts` | `TEST_MAP_DATA` | Small map for tests and dev: 24 × 14 tiles, two zones (`TEST_ZONE_MEETING` open, `TEST_ZONE_LIBRARY` private), one locked area `terrace`, two spawns. Zone ids are fixed UUIDs. |
| `template-map.ts` | `templateMap` | `team_office` returns the drawn map; every other template uses `TEST_MAP_DATA` for now (`TODO(spec/12)`: per-template maps for the rest). Shared by `api` (creates `zones` rows) and `world` (loads the map) so they do not diverge. Its comments are still in the file because an open PR touches it. |
| `maps/` | Team office map | See `maps/README.md`. |
| `index.ts` | Re-exports | Public surface of the folder. |

## Notes

- Server decides: positions, zone entry and locks are computed here, from input the client sends as an intent. The client only sends intents.
- `avatars:delta` contains only avatars that changed in the tick, so a still avatar produces no delta.
- Open TODO in `movement.ts` (kept on purpose, spec reference retained in the code): handle press triggers once an interact message exists in spec/04.
- A TODO in `space-sim.ts`: proximity grouping (on below 3 tiles, off above 3.6, hysteresis, at most 12 streams) belongs to the media layer of world and client. Spec/04 has no "nearby" chat channel, and the glossary forbids one.
- Zone rhythm, focus and items are not part of `SpaceSim`; `world` handles them.

## Testing

Tests are in `packages/core/test/sim/` (`space-sim.test.ts`, `prediction.test.ts`, `shapes.test.ts`, `clock-sync.test.ts`, `movement.test.ts` for the slip rule on a synthetic gap; `maps/` for the drawn map). `space-sim.test.ts` drives `SpaceSim` with fixed `now` values and checks the messages and facts it returns. `prediction.test.ts` covers the predictor's snapping and smoothing. Run with `bun test` inside `packages/core`. Some expected values come from the spec or the design files; the test files say where.
