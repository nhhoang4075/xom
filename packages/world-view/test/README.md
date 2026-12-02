# test

Purpose: unit tests for the pure modules of `world-view`. The folder mirrors `src/`. Expected values come from the spec or from the owner's design files, not from the generated output.

Run: `bun test packages/world-view`.

## Folders

| Folder | Tests | Covers |
|---|---|---|
| `avatar/` | `label-rules.test.ts` | Bubble lifetime of 4 s, lines and length per zoom level, name visibility, label expiry |
| `camera/` | `zoom.test.ts` | Default zoom by screen width, indicator scale |
| `items/` | `item-geometry.test.ts`, `door-states.test.ts`, `door-animation.test.ts`, `obstacle-active.test.ts` | Anchor and footprint-bottom sort key, door state from avatar feet, door animation frames, active obstacles against the simulation |
| `look/` | `animations`, `layer-plan`, `look-key`, `sheet-files`, `bake`, `grey-default`, `bake-queue`, `texture-registry`, `look-cache`, `catalog-art` tests; `fake-canvas.ts` is the canvas double | Sheet and animation values, body-outfit-hair layer order, row mirroring, bake budget of 2 per frame, texture reference count and 60 s expiry, the catalog against the Sprite Lab sheets (skipped without the private art) |
| `maps/` | `flat-render-map.test.ts`, `team-office-render.test.ts`, `team-office-floor.test.ts`, `team-office-items.test.ts` | Flat fallback map; team_office render data built from the design files; floor tiles against the design page's own `floorAt`; item render data |
| `scene/` | `depth.test.ts` | Depth values, y-sorting, item depth, indicator depth |
| `scripts/` | `bake-item-sheet.test.ts`, `bake-avatar-sheets.test.ts`, `door-sheet-frames.test.ts` | Item and avatar sheet baking with synthetic sheets; frame facts of the real sliding glass sheet (skipped without the private art) |

## Rules

- Test names follow the language of the behaviour they check: English.
- The team_office test reads `design/` directly, so it fails when the committed `team-office.render.json` is stale. Fix it with `bun run maps:build`.
- Values that come from `spec/12-world.md` (zoom 1 = 32 px per tile, 0.75 under 480 px, depth table) are written into the tests as literals, so a change to the spec shows up as a failing test.

## Testing scope

These tests need no network, no database and no browser. Only `door-sheet-frames.test.ts` and `look/catalog-art.test.ts` read the private art and are skipped when it is missing. They do not cover WebGL rendering, camera behaviour or pointer focus.
