# maps

Purpose: render data for one map: the tile grids of the three base layers, the zones and areas as drawn, and the baked tileset constants. The data is pure; nothing here touches the file system except through `scripts/`.

## Files

| File | What it does |
|---|---|
| `render-map.ts` | Types (`RenderMap`, `TileGrid`, `TileSpec`, `DrawOp`) and constants (tile sizes, tileset layout, base layers, `tilesetFile`, `gridOf`) |
| `flat-render-map.ts` | `flatRenderMap(simMap)`: flat render data for maps without drawn art |
| `format-render-map.ts` | `formatRenderMap(map)`: stable JSON text of `render.json` |
| `render-map-for.ts` | `renderMapFor(templateKey)`: picks the drawn data for `team_office`, flat data for other templates |
| `build-team-office-render.ts` | `buildTeamOfficeRender(layout, collision)`: builds the team_office render data from the design files |
| `team-office.render.json` | Generated and committed output of `maps:build`. Do not edit by hand |

## Tileset rules

- One art tile is 16 px (`ART_TILE_PX`). Sheets are exported 2x with nearest-neighbour, so one tile is 32 px on screen (`ART_SCALE`, `spec/12-world.md` §1.3).
- Tiles are laid out 16 per row (`TILESET_COLUMNS`) with a margin of 2 px and a spacing of 2 px. Each tile has a 1 px extruded border that repeats its edge pixels (`TILESET_EXTRUDE`).
- Margin and spacing have the same value on purpose: the Phaser 4.2.1 `TilemapGPULayer` shader steps by `tileSize + margin` and ignores spacing, so the margin must equal the gap between tiles (2 px, one extruded border on each side). Spacing is still set because Phaser's own frame maths uses it.
- Empty cells hold `EMPTY_TILE` (-1).

## Grid rules

- Every grid covers `(width + 2 * pad) x (height + 2 * pad)` cells with origin `(-pad, -pad)`. The team_office build uses `pad = 2`, so tall walls can rise above row 0.
- Layers: `floor` (depth 0), `shadows` (depth 2), `walls` (depth 3). Wall tiles in the rows above a run are stacked for tall walls.
- `drawn: false` maps always use the flat fallback tileset.
- The character foot box (`hitbox`, 28 x 14 world px for team_office) comes from the drawn collision file. The debug overlay uses it.

## team_office build (`build-team-office-render.ts`)

- Pure: no I/O. `scripts/maps-build.ts` reads the design files and writes the JSON.
- Tile choices follow `design/world-team-office.html`, the working reference.
- A wall cap is 1 px edge, 4 px white, 1 px edge (art px).
- A wall with floor to its south is a two-tile face: the cap on the wall tile, the body on the floor tile below.
- Each draw op of the wall layer belongs to exactly one cell (all are cell-aligned or inside one cell). The ordered ops of a cell are its recipe. Cells with the same recipe share one tile (autotile style).
- The entrance floor is drawn over the shadow, so it gets no shadow tile.
- Extra body rows repeat the last pixel row of the cap tile (flat body) over one tile.
- Side columns of tall wall runs are thin border strips rising above the run, with the corner on top.

## flat and format rules

- `flatRenderMap`: every free tile is flat floor, every `#` tile is a flat wall block. Used for every template without drawn art.
- `formatRenderMap`: one tile and one grid row per line, so a changed design gives a readable diff. The same input always gives the same bytes.

## Testing

`test/maps/flat-render-map.test.ts` covers the flat fallback. `test/maps/team-office-render.test.ts` reads the design files and checks the committed `team-office.render.json` against a fresh build, the 60 x 35 size, the grid margin, floor and wall coverage, the entrance tile, tall walls and the hitbox.
