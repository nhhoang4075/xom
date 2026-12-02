# packages/world-view/test/items

Tests of furniture and door items in the world view.

## Files

| File | Covers |
| --- | --- |
| `door-animation.test.ts` | Door animation speed; default 12 frames per second. |
| `door-states.test.ts` | Each door starts in the state the source gives it (closed when the source has none open). |
| `item-geometry.test.ts` | Item geometry, for example the bottom of a multi-row footprint is the bottom of its lowest row. |
| `obstacle-active.test.ts` | Obstacles in the debug overlay: an obstacle without a door is always drawn. |

## Testing

Run with `bun test` in `packages/world-view`.
