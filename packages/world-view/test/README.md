# test

Purpose: unit tests for the pure modules of `world-view`. The folder mirrors `src/`. Expected values come from the spec or from the owner's design files, not from the generated output.

Run: `bun test packages/world-view`.

## Folders

| Folder | Tests | Covers |
|---|---|---|
| `avatar/` | `label-rules`, `level-animation`, `hover`, `occlusion` tests | Bubble lifetime of 4 s, lines and length per zoom level, name visibility incl. far hover, label expiry, reduced walk frames, hover reach, occlusion box and cap of 3 |
| `assets/` | `asset-url` test | Local `/world/...` path when the base is unset or empty, `https://cdn.example.test/world/...` with a base, trailing slash removed, http rejected except localhost |
| `camera/` | `zoom`, `zoom-presets`, `zoom-state`, `zoom-gestures`, `tap-tracker` tests | Default zoom by screen width, indicator scale, the eight presets and their levels, fit zoom, preset steps, wheel and pinch steps, tap versus drag |
| `path/` | `path-dots.test.ts` | Dot spacing along an auto-walk route |
| `items/` | `item-geometry.test.ts`, `door-states.test.ts`, `door-animation.test.ts` | Anchor and footprint-bottom sort key, door state read from the source, door animation frames |
| `look/` | `animations`, `layer-plan`, `look-key`, `sheet-files`, `bake`, `grey-default`, `bake-queue`, `texture-registry`, `look-cache`, `catalog-art` tests; `fake-canvas.ts` is the canvas double | Sheet and animation values, body-outfit-hair layer order, row mirroring, bake budget of 2 per frame, texture reference count and 60 s expiry, the catalog against the Sprite Lab sheets (skipped without the private art) |
| `maps/` | `flat-render-map`, `team-office-render`, `team-office-floor`, `team-office-items`, `team-office-walls`, `wall-sort-lines`, `render-map-over` tests | Flat fallback map; team_office render data built from the design files; floor tiles against the design page's own `floorAt`; item render data; wall sort lines against the design export; the optional over layer |
| `scene/` | `depth.test.ts` | Depth values (incl. over 100000 and occlusion copy 100001), y-sorting, wall tile depth, item depth, indicator depth |
| `zone/` | `event-sign.test.ts` | Event sign text and position per zoom level, door and label points of team_office, cutting a long name |
| `scripts/` | `bake-item-sheet.test.ts`, `bake-avatar-sheets.test.ts`, `door-sheet-frames.test.ts` | Item and avatar sheet baking with synthetic sheets; frame facts of the real sliding glass sheet (skipped without the private art) |

## Rules

- Test names follow the language of the behaviour they check: English.
- The team_office test reads `design/` directly, so it fails when the committed `team-office.render.json` is stale. Fix it with `bun run maps:build`.
- Values that come from `spec/12-world.md` (zoom 1 = 32 px per tile, the zoom presets, depth table, occlusion alpha 0.35) are written into the tests as literals, so a change to the spec shows up as a failing test.

## Testing scope

These tests need no network, no database and no browser. Only `door-sheet-frames.test.ts` and `look/catalog-art.test.ts` read the private art and are skipped when it is missing. They do not cover WebGL rendering, camera behaviour or pointer focus.
