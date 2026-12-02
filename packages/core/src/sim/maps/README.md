# Map data

Purpose: the drawn map of the `team_office` template, built into a `MapData` that `SpaceSim` loads. The map is the only template with its own geometry; other templates use the test map for now (see `sim/template-map.ts`).

## Files

| File | Role |
| --- | --- |
| `team-office.data.ts` | Generated data: wall kinds with their cells, drawn item instances with colliders and interact shapes, zones, areas and spawns. Its header says "GENERATED FILE. Do not edit by hand" and names `scripts/gen-team-office-map.ts` as the generator. Not changed by the comment cleanup: the generator lives outside `packages/core` (repo-level `scripts/`), so the header comment is kept. |
| `team-office.ts` | `buildTeamOfficeMap()` and `TEAM_OFFICE_MAP_DATA`: turns the generated data into `MapData` (pure, no I/O). |

## Notes

- Walls and items block by their drawn shapes (spec/12 §4.3a). An item without a collider does not block; an undrawn item must not block (covered by a test).
- Each wall cell is a special item: cells of one kind share the kind's shapes, placed at the cell's bottom-left corner.
- A door blocks with `collider.default` while closed and with `collider.open` while open. When there is no `open` shape, `default` is used. Each door's `interact` shapes become its auto-open triggers (`syncDoors` in `sim/movement.ts`).
- Zone ids are fixed UUIDs in the `0198b000-…` range (the test map uses `0198a000-…`), so `api` (zone rows) and `world` agree.
- Coordinates: shapes in the data are relative to the item's bottom-left with y up; `at` and wall cells are map positions with origin top-left and y down (see `sim/shapes.ts`).
- Do not edit `team-office.data.ts` by hand. Change the generator, then regenerate.

## Testing

`packages/core/test/sim/maps/team-office.test.ts` checks the built map against values from the owner's design files (`design/`), not against the generated module. It covers door rectangles and the foot-box position at a doorway, and that an undrawn item does not block.
