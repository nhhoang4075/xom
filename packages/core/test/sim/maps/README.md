# packages/core/test/sim/maps

Tests that the `team_office` simulation map matches the design tool export.

## Files

| File | Covers |
| --- | --- |
| `team-office.test.ts` | `team_office` map: size 60 x 35 and the layout lists. |
| `team-office-collision.test.ts` | Collision equals the design tool: hitbox and speed in the design export are the ones the simulation uses. |
| `design-collision.ts` | Test helper: types for the design export and `loadDesignCollision`, which reads it. Not a test. |

## Testing

Run with `bun test` in `packages/core`.
