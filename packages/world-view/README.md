# world-view

Purpose: Phaser 4 view of one space. It draws the floor, walls, zones and placeholder avatars from state it is given. It makes no network calls, reads no database and does not use React. It never writes state.

Spec: `spec/12-world.md`, `spec/13-avatar.md`, `spec/_decisions.md` (entry of 02/12/2026 on the team_office drawing source).

## Folders

| Path | What it holds |
|---|---|
| `src/` | Entry point, `createWorldView`, the input types the scene reads |
| `src/avatar/` | Placeholder avatar colour |
| `src/camera/` | Default zoom and indicator scale |
| `src/maps/` | Render data types, flat fallback map, team_office render data |
| `src/scene/` | Phaser scene, tile layers, avatars, zones, depth values |
| `scripts/` | Build steps for render data and tilesets |
| `test/` | Unit tests for the pure modules |

## Scripts

| Command | Effect |
|---|---|
| `bun run maps:build` | Writes `src/maps/team-office.render.json` from the design files |
| `bun run assets:build` | Writes tilesets to `apps/web/public/world/` from the private LimeZu sheets |
| `bun test packages/world-view` | Runs the unit tests |

## How the render data is built

1. The owner draws team_office in `design/` (`world-layout.team_office.compact.json`, `collision.team_office.json`). These files are the source of the map, not Tiled (`spec/_decisions.md`, 02/12/2026).
2. `maps:build` runs `scripts/maps-build.ts`, which turns them into `src/maps/team-office.render.json`. That JSON is committed. `test/maps/team-office-render.test.ts` checks that the committed file equals what the build produces.

## How the tilesets are built

1. The art comes from LimeZu Room Builder sheets under `assets-private/limezu-full`. This folder is gitignored. LimeZu files must never be committed.
2. The assets folder is searched in this order: `XOM_ASSETS_PRIVATE`, then `assets-private` in this checkout, then `assets-private` of the main worktree (from the git common dir).
3. `assets:build` draws each distinct tile of the render JSON from its recipe, scales it 2x with nearest-neighbour (16 px art becomes 32 px), and lays the tiles out in a sheet with a 1 px extruded border. See `src/maps/render-map.ts` for the constants.
4. Output goes to `apps/web/public/world/` and is served in dev only. Production upload to R2 under `world/` is still open: `TODO(spec/12 §1.3)` in `scripts/assets-build.ts`.
5. If a tileset file is missing, the scene falls back to a flat-colour tileset built in code (see `src/scene/README.md`).

## Testing

`bun test packages/world-view` runs the tests in `test/`. They need no network, no database and no browser. Rendering itself (WebGL, camera, pointer focus) is not covered by these tests.
