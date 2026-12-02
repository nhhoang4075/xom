# world-view

Purpose: Phaser 4 view of one space. It draws the floor, walls, items (furniture and doors), zones and placeholder avatars from state it is given. It makes no network calls, reads no database and does not use React. It never writes state.

Spec: `spec/12-world.md`, `spec/13-avatar.md`, `spec/_decisions.md` (entry of 02/12/2026 on the team_office drawing source).

## Folders

| Path | What it holds |
|---|---|
| `src/` | Entry point, `createWorldView`, the input types the scene reads |
| `src/avatar/` | Placeholder avatar colour |
| `src/camera/` | Default zoom and indicator scale |
| `src/items/` | Pure item rules: anchor and sort geometry, door state, active obstacles |
| `src/maps/` | Render data types, flat fallback map, team_office render data, item builder |
| `src/scene/` | Phaser scene, tile layers, item sprites, shadows, collision overlay, avatars, zones, depth values |
| `scripts/` | Build steps for render data, tilesets and item sheets |
| `test/` | Unit tests for the pure modules |

## Scripts

| Command | Effect |
|---|---|
| `bun run maps:build` | Writes `src/maps/team-office.render.json` from the design files |
| `bun run assets:build` | Writes tilesets and item sheets to `apps/web/public/world/` from the private LimeZu sheets |
| `bun test packages/world-view` | Runs the unit tests |

## How the render data is built

1. The owner draws team_office in `design/` (`world-layout.team_office.compact.json`, `collision.team_office.json`, `collision-export.team_office.json`). These files are the source of the map, not Tiled (`spec/_decisions.md`, 02/12/2026). The items come from `collision-export.team_office.json`, the same export that feeds the server collision data.
2. `maps:build` runs `scripts/maps-build.ts`, which turns them into `src/maps/team-office.render.json`: the three tile grids plus `itemKinds` (one sprite recipe per distinct item key) and `items` (one entry per placed item with anchor, footprint, sort line, depth group, placement, shadow and door key). That JSON is committed and never edited by hand. `test/maps/team-office-render.test.ts` checks that the committed file equals what the build produces.

## How the tilesets are built

1. The art comes from LimeZu Room Builder sheets under `assets-private/limezu-full`. This folder is gitignored. LimeZu files must never be committed.
2. The assets folder is searched in this order: `XOM_ASSETS_PRIVATE`, then `assets-private` in this checkout, then `assets-private` of the main worktree (from the git common dir).
3. `assets:build` draws each distinct tile of the render JSON from its recipe, scales it 2x with nearest-neighbour (16 px art becomes 32 px), and lays the tiles out in a sheet with a 1 px extruded border. See `src/maps/render-map.ts` for the constants.
4. Output goes to `apps/web/public/world/` and is served in dev only. Production upload to R2 under `world/` is still open: `TODO(spec/12 §1.3)` in `scripts/assets-build.ts`.
5. The same run bakes one sheet per item kind to `apps/web/public/world/team_office/items/<item-key-kebab>.png`: the frames of the states side by side (column = state), art 16 px per tile scaled 2x, anchor bottom-left. The 67 kinds cover all 123 placed items, so nothing is drawn as a placeholder.
6. Run `bun run assets:build` once per checkout before opening the map. If a tileset file is missing, the scene falls back to a flat-colour tileset built in code. If an item sheet is missing, that item and its shadow are not drawn and the scene logs `world-view: N of M items have no sheet, not drawn (run bun run assets:build)` (see `src/scene/README.md`).

## Items, shadows, doors and the collision overlay

- Items are y-sorted with the world: depth `1000 + sortY + x / 100000`. Items hung on a wall are not sorted and draw at the wall-decor depth. See `src/scene/README.md` for the depth table.
- Each item with a collider and a floor placement gets one soft ellipse shadow at the shadow depth. Doors and wall-hung items get none.
- A door item has two states, `default` (closed) and `open`. The view switches the frame from the avatar foot positions with the core `syncDoors`; no new server message is needed.
- The collision overlay draws the shapes of `@xom/core` collision data: blocking obstacles in red (for the current door state), door triggers in green, avatar foot boxes in cyan. It is hidden by default. Press the Backquote key (the key left of 1) while the map has focus, pass `collisionDebug: true` to `createWorldView`, or call `view.setCollisionDebug(true)`.

## Testing

`bun test packages/world-view` runs the tests in `test/`. They need no network, no database and no browser, and no LimeZu files (the sheet baking test uses synthetic images). Rendering itself (WebGL, camera, pointer focus, the overlay) is not covered by these tests.
