# scripts (world-view)

Purpose: build steps that turn the owner's design files and the private LimeZu art into data and assets for `world-view`. Run from the repo root with the `package.json` commands.

## Files

| File | What it does | Reads | Writes |
|---|---|---|---|
| `maps-build.ts` | Builds the team_office render data (`bun run maps:build`) | `design/world-layout.team_office.compact.json`, `design/collision.team_office.json`, `design/collision-export.team_office.json` | `src/maps/team-office.render.json` |
| `assets-build.ts` | Bakes the team_office tilesets and item sheets (`bun run assets:build`) | `assets-private/limezu-full/...` (gitignored), `src/maps/team-office.render.json` | `apps/web/public/world/*.png`, `apps/web/public/world/team_office/items/*.png` |
| `bake-item-sheet.ts` | `bakeItemSheet(kind, loadSheet)`: draws the pieces of each state, puts the states side by side and scales 2x | an item kind and a sheet loader | a PNG in memory |
| `composite-pixel.ts` | `compositeOver`: alpha-over of one RGBA pixel, shared by the tile and item bakes | | |

## Non-obvious rules

- `assets-build.ts` draws each distinct tile of the render JSON from its recipe, scales it 2x, and lays the tiles 16 per row with margin 2, spacing 2 and a 1 px extruded border.
- `bake-item-sheet.ts` takes the sheet loader as a parameter, so the test feeds it synthetic images and needs no LimeZu files. Each state is one column of the sheet; a piece with a cell mask copies only the listed 16 px cells.
- Every item of the render data has an available source sheet, so `assets:build` writes all 67 item sheets and nothing falls back to a placeholder. A missing LimeZu file stops the build with its path in the error.
- LimeZu files must never be committed. `assets-private/` is gitignored.
- The assets folder is looked up in this order: `XOM_ASSETS_PRIVATE`, then `assets-private` in this checkout, then `assets-private` of the main worktree (from the git common dir). The first folder that contains `limezu-full` wins.
- The output in `apps/web/public/world/` is for dev only. Production upload to R2 under `world/` is open: `TODO(spec/12 §1.3)` in `assets-build.ts`, the only comment kept by the comment-stripping tool in this folder.
- `maps-build.ts` prints the number of distinct wall tiles, floor tiles and shadow tiles, and the item and item kind counts, it wrote.
- The render data comes from `design/`, not Tiled (`spec/_decisions.md`, entry of 02/12/2026).

## Testing

`test/scripts/bake-item-sheet.test.ts` covers the item bake with synthetic sheets (state columns, offsets, masks, 2x scale). `assets-build.ts` itself needs the private art and is run by hand. `test/maps/team-office-render.test.ts` checks that the committed render JSON equals what `maps:build` produces from the design files.
