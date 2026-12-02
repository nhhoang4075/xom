# items

Purpose: pure rules the view needs to place and animate SpaceItems (furniture, doors) without Phaser: footprint and anchor geometry, door open state from avatar feet, and which collision obstacles are active for the current door state.

## Files

| File | What it does |
|---|---|
| `item-geometry.ts` | `footprintBottomY`, `sortLineY`, `topLeftOfAnchor`, `anchorOfFootprint`, `boxesOverlap`, `WorldPoint`, `WorldBox` |
| `door-states.ts` | `DoorStates`: open or closed per `doorKey`, read from the function the host gives (`WorldViewSource.doorOpen`); it holds no state of its own |
| `door-animation.ts` | `DoorAnimation`: the frame of one door while it opens or closes; `DOOR_FRAMES_PER_SECOND` (12) |
| `obstacle-active.ts` | `obstacleActive(obstacle, isDoorOpen)`: whether a collision obstacle blocks in the current door state |

## Non-obvious rules

- Item sprites are anchored bottom-left (`spec/12-world.md` §7.1). `topLeftOfAnchor` turns the anchor into the top-left of the frame; the scene uses `setOrigin(0, 1)` for the same result.
- The sort line of an item is the anchor y minus the exported `sortY` (owner decision of 30/11/2026, `sortY` is measured up from the bottom-left). An item without `sortY` sorts by the bottom of its footprint, so a multi-row item uses its lowest row (`spec/12-world.md` §5).
- Door state is not computed in the view. `DoorStates` asks `WorldViewSource.doorOpen(doorKey)`, and the web client answers with the door state of its own map, which `syncDoors` and the built-in door gates (area, room lock, `zone_access`) keep up to date for the avatar prediction. So a door is drawn open exactly when the simulation would open it; there is no second copy of the opening rule in the view (`spec/_decisions.md`, entry of 03/12/2026 on door binding).
- `DoorAnimation(frameCount)` is a pure state machine with an injected clock: `setOpen(open)` sets the direction and `advance(nowMs)` returns the frame. Opening runs forward from the current frame to the last one, closing runs back to frame 0, one frame every 1/12 s (`DOOR_FRAMES_PER_SECOND`, the only place the speed is set). A flip in the middle keeps the current frame and goes the other way. A flip also clears the time collected toward the next step. The time is counted in integer frames-times-milliseconds, so 250 ms at 12 fps is exactly 3 frames.
- The animation is drawing only. It reads the open state that `DoorStates` reports and never writes it, so colliders and the debug overlay change at once while the sprite still plays (`spec/_decisions.md`, entry of 02/12/2026 on door animation).
- `obstacleActive` is only a display filter for the debug overlay. It reads the same `doorKey` and `when` fields as the simulation; `test/items/obstacle-active.test.ts` checks it against `createMap().overlapsObstacle` so the two cannot drift.
- Nothing here imports Phaser, the DOM or the file system.

## Testing

`test/items/` covers each file: anchor conversion and footprint-bottom sort key (`item-geometry.test.ts`), door state from foot positions including the `y - 1` edge (`door-states.test.ts`), the door animation at 12 fps, forward, backward, flips in the middle, independence from the door state and the frame counts of the team_office door kinds (`door-animation.test.ts`), and consistency with the simulation (`obstacle-active.test.ts`).
