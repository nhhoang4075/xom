# scripts (world-view)

Purpose: build steps that turn the owner's design files and the private LimeZu art into data and assets for `world-view`. Run from the repo root with the `package.json` commands.

## Files

| File | What it does | Reads | Writes |
|---|---|---|---|
| `maps-build.ts` | Builds the team_office render data (`bun run maps:build`) | `design/world-layout.team_office.compact.json`, `design/collision.team_office.json` | `src/maps/team-office.render.json` |
| `assets-build.ts` | Bakes the team_office tilesets (`bun run assets:build`) | `assets-private/limezu-full/...` (gitignored), `src/maps/team-office.render.json` | `apps/web/public/world/*.png` |

## Non-obvious rules

- `assets-build.ts` draws each distinct tile of the render JSON from its recipe, scales it 2x, and lays the tiles 16 per row with margin 2, spacing 2 and a 1 px extruded border.
- LimeZu files must never be committed. `assets-private/` is gitignored.
- The assets folder is looked up in this order: `XOM_ASSETS_PRIVATE`, then `assets-private` in this checkout, then `assets-private` of the main worktree (from the git common dir). The first folder that contains `limezu-full` wins.
- The output in `apps/web/public/world/` is for dev only. Production upload to R2 under `world/` is open: `TODO(spec/12 §1.3)` in `assets-build.ts`, the only comment kept by the comment-stripping tool in this folder.
- `maps-build.ts` prints the number of distinct wall tiles, floor tiles and shadow tiles it wrote.
- The render data comes from `design/`, not Tiled (`spec/_decisions.md`, entry of 02/12/2026).

## Testing

No test in this folder. `test/maps/team-office-render.test.ts` checks that the committed render JSON equals what `maps:build` produces from the design files.
