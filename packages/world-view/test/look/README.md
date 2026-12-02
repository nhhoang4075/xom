# packages/world-view/test/look

Tests of the avatar look pipeline: sprite sheets, baking, caching and textures (spec/13).

## Files

| File | Covers |
| --- | --- |
| `animations.test.ts` | Sheet layout: 6 columns by 13 rows of 32 x 64 frames make a 192 x 832 sheet; the 2x source is 96 x 416 (spec/13 sections 1 and 3). |
| `bake.test.ts` | `mirrorRightRows`: each left frame is flipped into the same column of the right row (spec/13 section 3). |
| `bake-queue.test.ts` | `BakeQueue`: at most 2 looks baked per frame (spec/13 section 8). |
| `catalog-art.test.ts` | The catalogue lists exactly the sheet files on disk, one per style and variant, and matches `manifest.json`. |
| `grey-default.test.ts` | The grey default look is a 192 x 832 sheet shown while a look waits (spec/13 section 8). |
| `layer-plan.test.ts` | Layer order: body, outfit, hair (spec/13 section 4). |
| `look-cache.test.ts` | `LookCache`: the grey default is published at once and is what a waiting look shows. |
| `look-key.test.ts` | `lookKey` starts with `look:` followed by 8 hex digits (spec/13 section 6). |
| `sheet-files.test.ts` | Sheet file names are `layer-style-variant.png` (spec/13 section 9). |
| `texture-registry.test.ts` | `TextureRegistry`: reference counted; a texture is removed after 60 seconds unused (spec/13 section 8). |
| `fake-canvas.ts` | Test double of the canvas and surfaces used by the bake tests. Not a test. |

## Testing

Run with `bun test` in `packages/world-view`.
