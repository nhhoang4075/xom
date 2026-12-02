# packages/world-view/test/maps

Tests of the render maps built from tile and design data, including the `team_office` map.

## Files

| File | Covers |
| --- | --- |
| `flat-render-map.test.ts` | `flatRenderMap`: one wall op per blocked tile, floor only on free tiles. |
| `render-map-over.test.ts` | Over layer: a map without one has only the three base tilesets. |
| `team-office-floor.test.ts` | Every floor cell of `team_office` uses the sheet cell the design page draws. |
| `team-office-items.test.ts` | One render item per item of the design export, one kind per distinct key. |
| `team-office-render.test.ts` | The committed `team-office.render.json` is what `maps:build` writes from the design files. |
| `team-office-walls.test.ts` | Wall sort lines of the design export list every wall cell once (spec/12 section 4.3a). |
| `wall-sort-lines.test.ts` | `wallSortLines`: a cell is named by its bottom-left corner, x / 32 and y / 32 - 1. |

## Testing

Run with `bun test` in `packages/world-view`.
