# world-view

Purpose: Phaser 4 view of one space. It draws the floor, y-sorted walls, items (furniture and doors), zones, the `over` layer and layered avatars with names and chat bubbles from state it is given. It makes no network calls, reads no database and does not use React. It never writes state.

Spec: `spec/12-world.md`, `spec/13-avatar.md`, `spec/_decisions.md` (entry of 02/12/2026 on the team_office drawing source).

## Folders

| Path | What it holds |
|---|---|
| `src/` | Entry point, `createWorldView`, the input types the scene reads |
| `src/avatar/` | Level-of-detail rules for names, bubbles and the walk, hover reveal, occlusion test |
| `src/camera/` | Zoom presets, default zoom, wheel and pinch steps, indicator scale, zoom level |
| `src/items/` | Pure item rules: anchor and sort geometry, door state, active obstacles |
| `src/look/` | Layered avatar: body, outfit and hair sheets, bake to one 192 x 832 canvas, bake queue, texture reference count |
| `src/path/` | Pure rule for the dots of an auto-walk route |
| `src/maps/` | Render data types, flat fallback map, team_office render data, item builder |
| `src/scene/` | Phaser scene, tile layers, wall sprites, item sprites, shadows, collision overlay, avatar sprites and labels, occlusion copy, zones, depth values |
| `scripts/` | Build steps for render data, tilesets and item sheets |
| `test/` | Unit tests for the pure modules |

## Scripts

| Command | Effect |
|---|---|
| `bun run maps:build` | Writes `src/maps/team-office.render.json` from the design files |
| `bun run assets:build` | Writes tilesets, item sheets, own-art sheets (`art/<itemKey>.png`, registered in `src/scene/space-item-art.ts`; space item sprites from `src/scene/space-item-sources.ts` baked from the LimeZu set into the same `art/` folder; radio: off frame then 8 music frames) to `world/art/`, and avatar sheets to `apps/web/public/world/` from the private art |
| `bun test packages/world-view` | Runs the unit tests |

## How the render data is built

1. The owner draws team_office in `design/` (`world-layout.team_office.compact.json`, `collision.team_office.json`, `collision-export.team_office.json`). These files are the source of the map, not Tiled (`spec/_decisions.md`, 02/12/2026). The items come from `collision-export.team_office.json`, the same export that feeds the server collision data.
2. `maps:build` runs `scripts/maps-build.ts`, which turns them into `src/maps/team-office.render.json`: the three tile grids (the walls grid also carries one sort line per tile, from the `sortY` of each wall kind in the export) plus `itemKinds` (one sprite recipe per distinct item key) and `items` (one entry per placed item with anchor, footprint, sort line, depth group, placement, shadow and door key). That JSON is committed and never edited by hand. `test/maps/team-office-render.test.ts` checks that the committed file equals what the build produces.

## How the tilesets are built

1. The art comes from LimeZu Room Builder sheets under `assets-private/limezu-full`. This folder is gitignored. LimeZu files must never be committed.
2. The assets folder is searched in this order: `XOM_ASSETS_PRIVATE`, then `assets-private` in this checkout, then `assets-private` of the main worktree (from the git common dir).
3. `assets:build` draws each distinct tile of the render JSON from its recipe, scales it 2x with nearest-neighbour (16 px art becomes 32 px), and lays the tiles out in a sheet with a 1 px extruded border. See `src/maps/render-map.ts` for the constants.
4. Output goes to `apps/web/public/world/` and is served in dev only. Production upload to R2 under `world/` is still open: `TODO(spec/12 §1.3)` in `scripts/assets-build.ts`.
5. The same run bakes one sheet per item kind to `apps/web/public/world/team_office/items/<item-key-kebab>.png`: the frames of the states side by side (column = state; a door kind with `doorFrames` has one column per animation frame), art 16 px per tile scaled 2x, anchor bottom-left. The 67 kinds cover all 123 placed items, so nothing is drawn as a placeholder.
6. The same run bakes the avatar sheets: for every style and variant of the wearable catalog (`@xom/core` `WEARABLE_ITEMS`) it reads `assets-private/avatars/<layer>/<layer>-XX-YY.png` (96 x 416, `spec/13-avatar.md` §3, §9; `body/body-XX.png` has no variant), scales it 2x and writes `apps/web/public/world/avatars/<layer>/<layer>-XX-YY.png`. A catalog file without source art is skipped and listed in the output; the build does not fail. A source of another size stops the build.
7. Run `bun run assets:build` once per checkout before opening the map. If a tileset file is missing, the scene falls back to a flat-colour tileset built in code. If an item sheet is missing, that item and its shadow are not drawn and the scene logs `world-view: N of M items have no sheet, not drawn (run bun run assets:build)` (see `src/scene/README.md`).

## Avatars, names and bubbles

- Each avatar is one sprite. Its sheet is composed in the browser from the layer sheets of its `Look` (`src/look/README.md`) and cached by look key. While a look waits, or when one of its sheets is missing, the avatar shows the grey default shape.
- The `Look` on the wire has `body`, `outfit` and `hair`; outfit and hair carry the variant, so each colour is a separate sheet (see `src/look/README.md`).
- Names sit under the feet, bubbles above the head for 4 s, both as map indicators of constant screen size. At `mid` zoom only the own avatar and people in the same zone have a name, bubbles are one shortened line and a walking avatar plays 2 walk frames. At `far` zoom an avatar is a dot tinted by presence, names show on hover, bubbles are hidden.
- Layer sheets are fetched on demand from `<assetsUrl>/world/avatars/` (`assetsUrl` is empty in dev, so `/world/avatars/`). Until `bun run assets:build` has written the avatar sheets into `apps/web/public/world/avatars/`, every avatar is grey: this is the state of the repository, not a bug of the view.

## Items, shadows, doors and the collision overlay

- Wall tiles and items are y-sorted with the avatars: depth `1000 + sortY + x / 100000`. An avatar whose feet are north of a wall's sort line is hidden behind that wall; one south of it is drawn over it. Items hung on a wall take the sort line of the wall they hang on and sit half a unit above it. See `src/scene/README.md` for the depth table.
- The `over` layer (depth 100000: lintels, roofs, canopies) is drawn above the sorted world when a map has one; team_office has no over data yet. When the own avatar's body box meets a non-empty over tile, a copy of it is drawn tinted at alpha 0.35 above the layer (depth 100001).
- Zoom jumps by preset: 2 and 1 (`near`), by mouse wheel or two-finger pinch. It starts at 1 on every screen size.
- Each item with a collider and a floor placement gets one soft ellipse shadow at the shadow depth. Doors and wall-hung items get none.
- A door item has two states, `default` (closed) and `open`. The view does not decide the state: it asks `WorldViewSource.doorOpen`, answered by the host's simulation (the web client's door gates), so a door that its gates keep closed is drawn closed. The three door kinds play their frames from 0 to the open frame (and back) at 12 frames per second; this is drawing only and colliders do not wait for it.
- The collision overlay draws the shapes of `@xom/core` collision data: blocking obstacles in red (for the current door state), door triggers and press-item interact areas in green, avatar foot boxes in cyan, locked area bounds in light orange with their gate tiles in stronger orange (these block walking while the area is locked, with no obstacle drawn), and zone rectangles as purple outlines (zone rules gate entry by the foot tile). It is hidden by default. Press the Backquote key (the key left of 1) while the map has focus, pass `collisionDebug: true` to `createWorldView`, or call `view.setCollisionDebug(true)`.

## Testing

`bun test packages/world-view` runs the tests in `test/`. They need no network, no database and no browser, and no LimeZu files (the sheet baking test uses synthetic images). Rendering itself (WebGL, camera, pointer focus, the overlay) is not covered by these tests.
