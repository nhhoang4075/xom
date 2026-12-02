# test/world

Purpose: tests for `src/world/collision.ts`, the collision data schema for map items.

## Files

| File | What it checks |
|---|---|
| `collision.test.ts` | shape kinds, collider state rules (`default` required, others optional), `CollisionData` parsing of a trimmed team office sample, `sortY` and `trigger` defaults, rejection of a wrong `schemaVersion`, and tolerance of unknown keys |

## Notes

- The sample is a trimmed copy of `design/collision.team_office.json`. When that design file changes, the sample does not need to follow, but any new rule in `collision.ts` needs a case here.
- Expected values come from spec/12-world.md §4.3a. No network or database is used.
