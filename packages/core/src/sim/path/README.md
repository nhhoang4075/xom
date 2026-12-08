# path

Purpose: click or tap to move (F-WLD-02). Finds a path with the same collision as movement and follows it with the same `dx`, `dy` intents the keys give. Pure: no DOM, no Phaser, no clock.

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `path-context.ts` | `pathContext`: what the planner may walk on | A `StandContext` for `canStand`, so walls, item colliders, locked areas and refusing zones are the movement rules. It also carries the start `elevation` (from the subject), the map's `elevations` and `topElevationAt`. Only the door state differs: an `auto` door counts as open when its gates let this user through, because it opens on approach; a `press` door keeps its current state. |
| `path-finder.ts` | `findPath(context, start, target)` | A* over a lattice of foot points 8 px apart, 8 directions, then string pulling. Each lattice point exists once per elevation of the map; a lattice step takes the elevation that the movement rules give (`elevationTo`), so the only way between elevations is the stairs. The goal is the target at `topElevationAt(target)` (a click where elevations overlap goes to the topmost one); a target on stairs is reached at either of its elevations. Smoothing keeps a shortcut only when it arrives at the same elevation. Returns the waypoints after `start`. When the target cannot be stood on or reached it ends at the reachable lattice point nearest to it; `null` when nothing is nearer than the start. A target inside a zone that refuses this user is planned as if admitted and cut one step inside the boundary (`planWalk`, `refused`), so the walk pushes into the boundary as the keys would, the server answers `zone:blocked`, and it is not re-planned. Where the zone's closed door stands outside the zone rectangle the push ends at the door, and the server answers from there (`../door/README.md`). |
| `path-leg.ts` | `legCorner`, `legElevation`, `legClear` | With 8-direction intents a leg between two points is walked diagonal first, then straight. Smoothing and the drawn route use that same shape. |
| `auto-walk.ts` | `AutoWalk`: follows a path tick by tick | A waypoint is reached within half a step on both axes, so a step cannot oscillate around it; the 6 px slip rule absorbs that error at corners. A jump of more than one tile (server correction) that blocks the next leg, or 8 ticks without progress, re-plans once; the next failure drops the walk. |
| `node-queue.ts` | Binary heap for the A* open set | |

## Testing

`packages/core/test/sim/path/`: `team-office-paths.test.ts` walks the paths with `SpaceSim` (every zone and back, sampled tiles) and times `findPath` against the 100 ms bound of spec/01 (best of 5 runs per target, because one sample also times garbage collection and other test files); `auto-walk.test.ts` covers giving up and replacing a path.
