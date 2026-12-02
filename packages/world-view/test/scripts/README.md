# packages/world-view/test/scripts

Tests of the asset baking scripts in `packages/world-view/scripts/`.

## Files

| File | Covers |
| --- | --- |
| `bake-avatar-sheets.test.ts` | `bakeAvatarSheets`: a 96 x 416 source becomes a 192 x 832 sheet with nearest-neighbour pixels (spec/13 sections 3 and 9). |
| `bake-item-sheet.test.ts` | `bakeItemSheet`: a piece sits at its left offset and lift above the frame bottom, scaled 2x. |
| `door-sheet-frames.test.ts` | Door sheet has 14 frames of 32 px; frame 9 (open) is the same picture as frame 5. |

## Testing

Run with `bun test` in `packages/world-view`.
