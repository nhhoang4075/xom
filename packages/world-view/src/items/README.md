# items

Purpose: pure rules the view needs to place and animate SpaceItems (furniture, doors) without Phaser: footprint and anchor geometry, door open state from avatar feet, and which collision obstacles are active for the current door state.

## Files

| File | What it does |
|---|---|
| `item-geometry.ts` | `footprintBottomY`, `sortLineY`, `topLeftOfAnchor`, `anchorOfFootprint`, `boxesOverlap`, `WorldPoint`, `WorldBox` |
| `door-states.ts` | `DoorStates`: open or closed per `doorKey`; `follow(footPoints)` updates it with the core `syncDoors` |
| `obstacle-active.ts` | `obstacleActive(obstacle, isDoorOpen)`: whether a collision obstacle blocks in the current door state |

## Non-obvious rules

- Item sprites are anchored bottom-left (`spec/12-world.md` §7.1). `topLeftOfAnchor` turns the anchor into the top-left of the frame; the scene uses `setOrigin(0, 1)` for the same result.
- The sort line of an item is the anchor y minus the exported `sortY` (owner decision of 30/11/2026, `sortY` is measured up from the bottom-left). An item without `sortY` sorts by the bottom of its footprint, so a multi-row item uses its lowest row (`spec/12-world.md` §5).
- Door state is computed in the view from avatar foot points `(x, y - 1)` with `syncDoors` from `@xom/core/sim`. A door is open while any foot is inside one of its `auto` interact shapes; `press` doors are skipped. The view does not copy that logic and the server sends no extra message for it.
- `obstacleActive` is only a display filter for the debug overlay. It reads the same `doorKey` and `when` fields as the simulation; `test/items/obstacle-active.test.ts` checks it against `createMap().overlapsObstacle` so the two cannot drift.
- Nothing here imports Phaser, the DOM or the file system.

## Testing

`test/items/` covers each file: anchor conversion and footprint-bottom sort key (`item-geometry.test.ts`), door state from foot positions including the `y - 1` edge (`door-states.test.ts`), and consistency with the simulation (`obstacle-active.test.ts`).
