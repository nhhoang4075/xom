# maps

Purpose: render data for one map: the tile grids of the base layers (floor, floor shadows, walls) and the optional `over` layer, the items (SpaceItems) with their sprite recipes, the zones and areas as drawn, and the baked tileset constants. The data is pure; nothing here touches the file system except through `scripts/`.

## Files

| File | What it does |
|---|---|
| `render-map.ts` | Types (`RenderMap`, `TileGrid`, `SortedTileGrid`, `TileSpec`, `DrawOp`, `ItemKind`, `ItemPiece`, `ItemState`, `RenderItem`) and constants (tile sizes, tileset layout, base layers, `OVER_LAYER`, `tilesetFile`, `tilesetGrids`, `tileFramePosition`, `gridOf`, `itemSheetFile`, `itemTextureKey`, `itemStateColumn`, `itemFrameCount`) |
| `wall-sort-lines.ts` | `wallSortLines(export)`: the sort line of each wall cell of the design export (`cell.y - sortY`), keyed `tx,ty` |
| `flat-render-map.ts` | `flatRenderMap(simMap)`: flat render data for maps without drawn art |
| `format-render-map.ts` | `formatRenderMap(map)`: stable JSON text of `render.json` |
| `render-map-for.ts` | `renderMapFor(templateKey)`: picks the drawn data for `team_office`, flat data for other templates |
| `build-team-office-render.ts` | `buildTeamOfficeRender(layout, collision, exported)`: builds the team_office render data from the design files (`exported` is `TeamOfficeExport`: the items and the walls of the collision export) |
| `build-team-office-items.ts` | `buildTeamOfficeItems(layout, exported)`: builds `itemKinds` and `items` from the collision export |
| `collision-map-for.ts` | `collisionMapFor(map)`: the `@xom/core` collision data of the map template, for the overlay and the doors |
| `team-office.render.json` | Generated and committed output of `maps:build`. Do not edit by hand |

## Tileset rules

- One art tile is 16 px (`ART_TILE_PX`). Sheets are exported 2x with nearest-neighbour, so one tile is 32 px on screen (`ART_SCALE`, `spec/12-world.md` §1.3).
- Tiles are laid out 16 per row (`TILESET_COLUMNS`) with a margin of 2 px and a spacing of 2 px. Each tile has a 1 px extruded border that repeats its edge pixels (`TILESET_EXTRUDE`).
- Margin and spacing have the same value on purpose: the Phaser 4.2.1 `TilemapGPULayer` shader steps by `tileSize + margin` and ignores spacing, so the margin must equal the gap between tiles (2 px, one extruded border on each side). Spacing is still set because Phaser's own frame maths uses it.
- Empty cells hold `EMPTY_TILE` (-1).

## Item rules (`build-team-office-items.ts`)

- Source: `design/collision-export.team_office.json` (123 placed items, 67 distinct keys). The older `design/world-objects.team_office.json` is a superseded seed and is not read. The layout's `items` and `decor` lists are not drawn either: the design tool does not show them (`SHOW_OBJECTS = false`).
- An `ItemKind` is one sprite recipe per key: the states and, per state, the ordered pieces (source sheet, rectangle in the sheet, optional cell mask, offset from the anchor, layer). Placing the same key twice with different sprites is a build error.
- A piece offset must be a whole number of art pixels; the build throws otherwise, so a half pixel cannot reach the baked sheet.
- Pieces are drawn in order of layer, then bottom row, then export order.
- A door item has the states `default` and `open`. The open frame is a known column of the three door sheets (surgery 5, vertical glass 3, sliding glass 5); an unknown door sheet is a build error. The design export used frame 9 for the sliding glass door; frame 9 is the same picture as frame 5, and frame 5 is on the way up, so the opening animation ends at frame 5.
- `ItemKind.doorFrames` (door kinds only): the number of animation frames from frame 0 to the open frame, both included. The sliding glass and surgery doors have 6 (frames 0 to 5) and the vertical glass door 4 (frames 0 to 3). The baked sheet of such a kind has one column per frame, so column 0 is `default` and column `doorFrames - 1` is `open` (`itemStateColumn`, `itemFrameCount`). Kinds without the field keep one column per state.
- `RenderItem`: `x, y` anchor (bottom-left, map px, y down), `footprint` (tile box of the collider, or one row if there is none), `placement` (`floor`, or `wall` when every piece stands on wall tiles), `group` (`sorted` or `wall-decor`; `floor-decor` is reserved), `sortY` (the sort line in map px), `wallSortY` (wall-hung items only: the largest sort line of the wall tiles under their pieces, the scene draws the item just above that wall), `layer`, optional `shadow` and `doorKey`.
- `sortY` of an item: anchor y minus the exported `sortY` when the export has it, otherwise the bottom of the footprint. Items at layer 1 or higher take the largest sort line among the lower-layer items they overlap.
- A shadow exists only for a floor item that has a collider and is not a door. Its width is the collider width, its height one sixth of that clamped to 5 to 12 px, and it sits 2 px above the collider bottom.

## Grid rules

- Every grid covers `(width + 2 * pad) x (height + 2 * pad)` cells with origin `(-pad, -pad)`. The team_office build uses `pad = 2`, so tall walls can rise above row 0.
- Layers: `floor` (depth 0), `shadows` (depth 2), `walls` (y-sorted like items, see below), `over` (depth 100000, optional). Wall tiles in the rows above a run are stacked for tall walls.
- `walls` is a `SortedTileGrid`: next to `rows` it holds `sortY`, the same grid of sort lines in map px (`EMPTY_TILE` where there is no tile). The scene draws each wall tile as an image at depth `1000 + sortY + x / 100000` (`spec/12-world.md` §4.3a: each wall cell is an item, sorted by its `sortY`).
- `over` is optional and has no `sortY`: it is a plain tile layer drawn above the sorted world (`spec/12-world.md` §5). A map without the field has no over layer. team_office has none yet: the design files hold no lintel, roof or canopy tile, so nothing is drawn there. A map that has one gets a fourth tileset `<mapKey>-over.png` from `assets:build`.
- `drawn: false` maps always use the flat fallback tileset.
- The character foot box (`hitbox`, 28 x 14 world px for team_office) comes from the drawn collision file. The debug overlay uses it.

## team_office build (`build-team-office-render.ts`)

- Pure: no I/O. `scripts/maps-build.ts` reads the design files and writes the JSON.
- Tile choices follow `design/world-team-office.html`, the working reference.
- Floor style of a cell: the style of its zone, then the style of its area, then the default floor (the `ownFloor` of the design page). A zone without a style of its own, such as `zone:event-hall`, takes the style of its area `area:event-hall`.
- A wall cap is 1 px edge, 4 px white, 1 px edge (art px).
- A wall with floor to its south is a two-tile face: the cap on the wall tile, the body on the floor tile below.
- Each draw op of the wall layer belongs to exactly one cell (all are cell-aligned or inside one cell). The ordered ops of a cell are its recipe. Cells with the same recipe share one tile (autotile style).
- Each draw op also belongs to one wall cell of the layout (the cap, the face body below it, the stacked rows above it): that cell's line is the sort line of the tile the op lands in. The sort line of a wall cell is its bottom edge minus the `sortY` of its kind in `design/collision-export.team_office.json` (0 for a thin wall, -32 for a faced wall: the foot of the drawn face). A tile whose ops belong to cells with different sort lines, and a wall cell missing from the export, are build errors.
- The entrance floor is drawn over the shadow, so it gets no shadow tile.
- Extra body rows repeat the last pixel row of the cap tile (flat body) over one tile.
- Side columns of tall wall runs are thin border strips rising above the run, with the corner on top.

## flat and format rules

- `flatRenderMap`: every free tile is flat floor, every `#` tile is a flat wall block. Used for every template without drawn art.
- `formatRenderMap`: one tile and one grid row per line, so a changed design gives a readable diff. The same input always gives the same bytes.

## Testing

`test/maps/flat-render-map.test.ts` covers the flat fallback and its wall sort lines. `test/maps/wall-sort-lines.test.ts` covers the cell and line conversion. `test/maps/team-office-walls.test.ts` checks every wall tile and wall-hung item of team_office against the design export. `test/maps/render-map-over.test.ts` covers the optional over layer (tilesets, JSON round trip) and the tileset frame positions. `test/maps/team-office-render.test.ts` reads the design files and checks the committed `team-office.render.json` against a fresh build, the 60 x 35 size, the grid margin, floor and wall coverage, the entrance tile, tall walls and the hitbox. `test/maps/team-office-floor.test.ts` evaluates the `floorAt` code of `design/world-team-office.html` on the layout and compares every floor cell with the baked tile choice. `test/maps/team-office-items.test.ts` checks that the render item count equals the design file count, that every item has a depth group and a sprite recipe, anchors, sort lines, layer lifting, wall items, door frames and door frame counts, shadows and the builder's error cases.
