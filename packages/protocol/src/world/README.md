# src/world

Purpose: the schema of collision data for map items and walls, read from the design files (`design/collision.*.json`). `packages/world-view/scripts/maps-build.ts` reads the team office file. The rules are in spec/12-world.md §4.3a (collision shapes and interaction areas) and §4.3 (tile properties).

## Files

| File | Responsibility |
|---|---|
| `collision.ts` | zod schemas for shapes, per-state colliders, interact areas and the full `CollisionData` document |

## Rules in `collision.ts`

- Units are world pixels (`TILE_PX` = 32 per tile). Shape coordinates are relative to the item's bottom-left corner, x to the right and y up.
- Shapes are discriminated by `type`: `rect` (bottom-left `x`, `y`, width `w` and height `h`, both at least 0), `poly` (at least 3 `[x, y]` vertices) and `circle` (center and radius `r` greater than 0). `Coord` rejects NaN and Infinity.
- `COLLIDER_STATES` is the only registration point for item states that can have their own collider. `default` is required; every other state is optional, and a state without its own list uses `default`.
- `INTERACT_TRIGGERS`: `auto` takes effect when the character's foot point is inside the area; `press` also needs the interact key. A missing `trigger` means `auto`.
- `ItemShapes`: a missing `sortY` means automatic depth sorting. Unknown keys (for example `door` in design data) are stripped when parsing, not rejected.
- `CollisionData` holds one design's data. `hitbox` is the character's foot box size and speed; these values come from the data files, not from this code.

## Testing

`test/world/collision.test.ts` checks the shape rules (a rectangle with negative width or NaN, a polygon with 2 points, a circle with radius 0 are rejected), `default` being required, the `schemaVersion` and hitbox speed checks, sortY and trigger defaults, and that unknown keys are tolerated. It parses a trimmed copy of the team office design file.
