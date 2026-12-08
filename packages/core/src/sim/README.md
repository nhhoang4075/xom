# Simulation

Purpose: the realtime model of one space (SpaceSim): avatar movement, collision, zones, room locks, knocks, chat rate limits and presence. The same movement code runs on the server (`SpaceSim`, used by `apps/world`) and on the client (`AvatarPredictor`), so both compute the same positions. Nothing here does I/O, sets timers or reads the clock: callers pass `now` (epoch ms) and `random`, and each method returns messages to send (`Outgoing`) and facts to store (`SimFact`).

## Folders

| Folder | Role |
| --- | --- |
| `space/` | `SpaceSim` and what holds one space together: shared state types, the tick, snapshots, replies and spawn positions. See `space/README.md`. |
| `avatar/` | The life of one avatar in a space: join and leave, input buffering, one movement step and presence. See `avatar/README.md`. |
| `zone/` | Zones inside a space: who may enter, occupancy, locks, knocks, chat, access and settings changes. See `zone/README.md`. |
| `door/` | Whether a door may open and whether it is open now. The server and the client model run the same rules. See `door/README.md`. |
| `path/` | Finding a path to a clicked destination and following it with movement intents. See `path/README.md`. |
| `prediction/` | Client-side simulation: predicting the own avatar, estimating the server tick and choosing the input lead. See `prediction/README.md`. |

## Files

Movement and geometry shared by every folder above.

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `movement.ts` | Movement step, collision, zone gate | Simulation rate 15 ticks/s (spec/04 §3). Speed 5 tiles/s = 160 px/s; diagonals normalised; `STEP_PX` is the most an avatar moves per tick. Foot box 26 × 14 px (spec/12 §3): x − 13 .. x + 13, y − 14 .. y, the foot point is the bottom edge. The step moves x then y in 1 px sub-steps and stops at the first refused sub-step. Slip rule (spec/_decisions.md 04/11/2026, point 6): when a wall refuses a sub-step and a free position exists up to `SLIP_PX` (6 px) sideways, the avatar is pushed 1 px sideways instead (the push costs one sub-step of the tick's distance; at most 6 pushes per axis move). Zone refusals (locked, private) never push. Every position reached, pushed or not, passed `canStand`. An intent expires after 4 ticks without a fresh input (`INTENT_TTL_TICKS`); input more than 16 ticks ahead is dropped (`MAX_INPUT_AHEAD_TICKS`). A zone is entered only through the zone gate. `footBox(point)` builds that box; the avatar step and `syncDoors` both use it. Every check takes an elevation (default 0): `canStand(ctx, x, y, elevation)`, `stepPosition` returns the new `elevation`, and each 1 px sub-step (and each slip push) first asks `elevationTo` whether it leaves stairs through their far end. At elevation 0 the `#` tiles, locked areas, map edge and elevation-0 obstacles block; above 0 only locked areas and the map edge block among the tiles, the foot box must lie on that elevation's surfaces and that elevation's obstacles block. |
| `elevation.ts` | Elevation and stairs (spec/12 §3.2) | `MapSurface` (`elevation` ≥ 1, `shape`) is walkable floor at that elevation; `MapStairs` (`stairsKey`, `rect` in world px from the top-left, `lower` < `upper`, `upperEnd` = the side of `rect` that is the upper end) joins two elevations. A foot box that overlaps stairs of its elevation must stay between the two sides, and its foot point must be inside the stairs or beyond the end of its own elevation (lower end at `lower`, upper end at `upper`); the part of the box beyond each end is checked at that end's elevation, the part inside the stairs only against the map edge and locked areas. The elevation changes only when the foot point leaves the stairs through the other end (`elevationAfter`). A box that overlaps two stairs of its elevation is refused. Surface containment samples the box outline every 2 px. |
| `map.ts` | `SimMap`, `createMap` | Plain-object map data from `grid.json` (`maps:build`, spec/12 §4.7). `rows` is `height` strings of `width` characters; `#` blocks, any other character is walkable. Zones are rectangles in tiles; two zones must not overlap. `createMap` throws when the rows have the wrong size, a zone is outside the map, or two zones overlap. An area stays blocked (its inside and its gates) until `unlockArea`. Doors start closed and only the `auto` trigger is handled in v1. A `MapDoor` carries `areaKey` and `zoneKey` (both `string | null`), its binding to an area and a zone. `isDoorClosedOn(doorKey, box)` says whether a box overlaps the door's closed-state colliders. `obstacleBlocks(obstacle, isDoorOpen)` is the one rule for whether an obstacle blocks in a door state; the world view's debug overlay calls it too. `distanceToTileRectPx` is shared with `scripts/door-binding.ts`. `overlapsObstacle(box, doorOpen?, elevation?)` takes another door state for planning a path and only sees obstacles of that elevation. Optional elevation data, all defaulting to the ground so older maps behave as before: `surfaces`, `stairs`, and `elevation` on obstacles, doors and interactables. A solid platform is a surface plus an elevation-0 obstacle with the same shape; a bridge has no ground obstacle. `topElevationAt(x, y)` is the highest surface (or stairs upper elevation) under a point, the target of a click. `createMap` throws on a surface at elevation 0 or stairs whose `lower` is not below `upper`. Zones are rectangles only; polygon zones are not supported yet. |
| `shapes.ts` | Collision geometry | Item data stores shapes relative to the item's bottom-left with y pointing up (spec/12 §4.3a). Simulation coordinates have origin top-left and y down, so shapes are placed once with `placeShape` and queried later. Boxes that only touch an edge do not overlap (`TOUCH_EPS`). Supports rectangles, circles and concave polygons (ray casting; `segmentCrossesBoxInterior` uses Liang-Barsky with strict bounds). |
| `template-map.ts` | `templateMap` | `team_office` returns the drawn map; every other template uses `TEST_MAP_DATA` for now (`TODO(spec/12)`: per-template maps for the rest). Shared by `api` (creates `zones` rows) and `world` (loads the map) so they do not diverge. Its comments are still in the file because an open PR touches it. |
| `test-map.ts` | `TEST_MAP_DATA` | Small map for tests and dev: 24 × 14 tiles, two zones (`TEST_ZONE_MEETING` open, `TEST_ZONE_LIBRARY` private), one locked area `terrace`, two spawns. Zone ids are fixed UUIDs. |
| `maps/` | Team office map | See `maps/README.md`. |
| `index.ts` | Re-exports | Public surface of the folder. |

## Notes

- Server decides: positions, elevations, zone entry and locks are computed here, from input the client sends as an intent. The client only sends intents; no message carries an elevation to the server.
- Elevation does not change seeing, hearing, chat or zones: `nearbyUserIds`, `zoneIdAt` and zone entry stay 2D.
- Not built here: proximity grouping (on below 3 tiles, off above 3.6, hysteresis, at most 12 streams) belongs to the media layer of world and client. Spec/04 has no "nearby" chat channel, and the glossary forbids one.

## Testing

Tests are in `packages/core/test/sim/` (`door/door-gates.test.ts` for the gates, hooks and bindings on the `team_office` map; `space/space-sim.test.ts`, `prediction/prediction.test.ts`, `shapes.test.ts`, `prediction/clock-sync.test.ts`, `movement.test.ts` for the slip rule on a synthetic gap; `maps/` for the drawn map). `space-sim.test.ts` drives `SpaceSim` with fixed `now` values and checks the messages and facts it returns. `prediction.test.ts` covers the predictor's snapping and smoothing. Run with `bun test` inside `packages/core`. Some expected values come from the spec or the design files; the test files say where.
