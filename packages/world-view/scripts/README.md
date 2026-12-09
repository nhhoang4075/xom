# scripts (world-view)

Purpose: build steps that turn the owner's design files and the private LimeZu art into data and assets for `world-view`. Run from the repo root with the `package.json` commands.

## Files

| File | What it does | Reads | Writes |
|---|---|---|---|
| `maps-build.ts` | Builds the team_office render data (`bun run maps:build`) | `design/world-layout.team_office.compact.json`, `design/collision.team_office.json`, `design/collision-export.team_office.json` | `src/maps/team-office.render.json` |
| `assets-build.ts` | Bakes the team_office tilesets, item sheets and avatar sheets (`bun run assets:build`) | `assets-private/limezu-full/...` and `assets-private/avatars/<layer>/*.png` (gitignored), `src/maps/team-office.render.json` | `apps/web/public/world/*.png`, `apps/web/public/world/team_office/items/*.png`, `apps/web/public/world/avatars/<layer>/*.png` |
| `bake-item-sheet.ts` | `bakeItemSheet(kind, loadSheet)`: draws the pieces of each state, puts the states side by side and scales 2x; a door kind with `doorFrames` gets one column per frame instead | an item kind and a sheet loader | a PNG in memory |
| `bake-avatar-sheets.ts` | `bakeAvatarSheets(files, readSource, write)`: checks each source is 96 x 416, scales it 2x, reports baked and missing files | the catalog file list and a source reader | PNGs through the writer |
| `find-assets-dir.ts` | `findAssetsDir(repoRoot)`: the folder that holds `limezu-full`, searched in the order below; shared by `assets-build.ts` and the sheet test | `XOM_ASSETS_PRIVATE`, `assets-private` folders | |
| `scale-png.ts` | `scalePng(png, factor)`: nearest-neighbour scale shared by the item and avatar bakes | | |
| `composite-pixel.ts` | `compositeOver`: alpha-over of one RGBA pixel, shared by the tile and item bakes | | |

## Non-obvious rules

- `assets-build.ts` draws each distinct tile of the render JSON from its recipe, scales it 2x, and lays the tiles 16 per row with margin 2, spacing 2 and a 1 px extruded border.
- `bake-item-sheet.ts` takes the sheet loader as a parameter, so the test feeds it synthetic images and needs no LimeZu files. Each state is one column of the sheet; a piece with a cell mask copies only the listed 16 px cells. A kind with `doorFrames` has one column per frame: column `c` draws the pieces of `default`, and a piece whose `sx` differs in the `open` state is moved to frame `c` of its source sheet (`sx + c * w`). The build throws if the open piece is not exactly `doorFrames - 1` frames after the closed one. This is how the sliding glass and surgery doors grow to 6 columns and the vertical glass door to 4.
- Every item of the render data has an available source sheet, so `assets:build` writes all 67 item sheets and nothing falls back to a placeholder. A missing LimeZu file stops the build with its path in the error.
- LimeZu files must never be committed. `assets-private/` is gitignored.
- The assets folder is looked up in this order: `XOM_ASSETS_PRIVATE`, then `assets-private` in this checkout, then `assets-private` of the main worktree (from the git common dir). The first folder that contains `limezu-full` wins.
- The output in `apps/web/public/world/` is served by Next in dev. In production the web app loads the same files from R2 when `NEXT_PUBLIC_ASSETS_URL` is set (see "Assets on R2"). Uploading them with a `bun run assets:publish` script is planned and tracked in issue #253 (real R2 adapter with `put`, then the script): `TODO(spec/12-world.md)` #253. The `TODO(spec/12 §1.3)` comment in `assets-build.ts` is the only comment kept by the comment-stripping tool in this folder.
- `maps-build.ts` prints the number of distinct wall tiles, floor tiles and shadow tiles, and the item and item kind counts, it wrote.
- The render data comes from `design/`, not Tiled (`spec/_decisions.md`, entry of 02/12/2026).

- Avatar sheets: the file list comes from the Look catalog (`catalogSheetFiles`), not from the folder, so a stray file in `assets-private/avatars/` is ignored. A missing source is a warning, not an error (see `src/look/README.md`).

## Assets on R2

- The files to upload are exactly what `assets:build` writes: `apps/web/public/world/team_office-*.png` (tilesets), `apps/web/public/world/team_office/items/*.png` and `apps/web/public/world/avatars/<layer>/*.png`, to the keys `world/<same relative path>`. The render data (`src/maps/team-office.render.json`) is not written there: it is imported into the world-view bundle, so it ships with the web build and is not loaded from R2.
- Until #253 lands, upload the files by hand with the Cloudflare CLI (`wrangler r2 object put`), keeping these keys.
- Content-Type by extension (`image/png`), `Cache-Control: public, max-age=3600` (stable keys, so not immutable).
- The web build reads `NEXT_PUBLIC_ASSETS_URL` (R2 public custom domain, https, no trailing slash). Unset or empty, URLs stay `/world/...`. The value is embedded at build time, so change it in Railway and redeploy `web`.
- The files come from another origin, so the bucket needs this CORS rule (replace the origins with the web origin or origins; GET only):

```json
[
  {
    "AllowedOrigins": ["https://xom.nguyenhuyhoang.work"],
    "AllowedMethods": ["GET"],
    "AllowedHeaders": ["Content-Type"],
    "MaxAgeSeconds": 3600
  }
]
```

## Testing

`test/scripts/bake-item-sheet.test.ts` covers the item bake with synthetic sheets (state columns, door frame columns, offsets, masks, 2x scale). `test/scripts/bake-avatar-sheets.test.ts` covers the avatar bake: 2x scale, missing sources, wrong size. `test/scripts/door-sheet-frames.test.ts` reads the real sliding glass sheet and is skipped when the private art is not found (frame 9 equals frame 5; frames 0 to 7 open and frames 8 to 13 close). `test/assets/asset-url.test.ts` covers `worldAssetUrl` and `parseAssetsUrl` (local path when unset, R2 path, trailing slash, http only on localhost). `assets-build.ts` itself needs the private art and is run by hand. `test/maps/team-office-render.test.ts` checks that the committed render JSON equals what `maps:build` produces from the design files.
