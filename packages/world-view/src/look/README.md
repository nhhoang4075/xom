# look

Purpose: turns a `Look` (the item keys of one avatar) into one 192 x 832 sprite sheet, and keeps the baked sheets alive. Pure canvas and data code: nothing here imports Phaser. The same functions are meant for the future Diện mạo preview screen (`spec/13-avatar.md` §8).

## Files

| File | What it does |
|---|---|
| `sheet-layout.ts` | Frame 32 x 64, sheet 6 x 13 frames = 192 x 832, source sheet 96 x 416, `frameIndex(row, column)` |
| `animations.ts` | `idle`, `walk`, `sit`, `wave` (frames, fps, loop, first row), `animationRow`, `animationFrames`, `animationKey`, the 13 `ANIMATION_REFS`, `MIRRORED_ROWS` |
| `resolve-look.ts` | `resolveLook(look)`: protocol `Look` (item keys) to parts with the catalog default variant |
| `look-key.ts` | `fnv1a`, `lookKey` = `look:` + fnv1a of the canonical JSON (two people with the same look share one texture) |
| `sheet-files.ts` | `sheetFile(layer, itemKey, back)` = `<layer>/<item-key-kebab>[-back].png`, `catalogSheetFiles()` for the build |
| `layer-plan.ts` | `DRAW_STEPS` (the nine steps) and `layerPlan(look)`: the ordered draws with file, mirror flag and palette channels |
| `palette-swap.ts` | Locked colour bands to variant ramps: `channelMapping`, `recolourMapping`, `swapPalette` on RGBA bytes |
| `bake.ts` | `LookBaker.bake(plan)` composes the layers on a canvas; `mirrorRightRows`; `contextOf` |
| `grey-default.ts` | `bakeGreyDefault`: the grey shape shown while a look waits or cannot be baked |
| `bake-queue.ts` | `BakeQueue`: at most 2 bakes per frame (`BAKES_PER_FRAME`) |
| `texture-registry.ts` | `TextureRegistry`: reference count per look key, removal after 60 s unused |
| `sheet-library.ts` | `SheetLibrary`: loads each source sheet once through an injected loader; remembers missing files |
| `look-cache.ts` | `LookCache`: wires library, queue, baker and registry; the scene only calls `textureFor`, `acquire`, `release`, `step` |

## Rules and failure modes

- Layer order (`spec/13` §4): hair back, accessory back, body, eyes, shoes, bottom, top, hair front, accessory front. A `fullBody` top skips the bottom. `skin` has no sheet: it only gives the ramp that recolours the body.
- A layer with `mirrorRight` (the default) has its left rows flipped frame by frame into the right rows (idle, walk, sit) before it is drawn. Row 12 (wave) has only `down`.
- The palette swap is one pass over the pixels: each locked colour maps to the colour of the same step of the variant ramp. A swapped result is never swapped again.
- Spec conflict handled in code: the colour `#5c4033` is in the iris band and in the second step of the hair band. In the `eyes` layer the iris is listed first and wins, so eyebrows must use the other three hair-band colours. See `test/look/palette-swap.test.ts`.
- The wire `Look` (`packages/protocol`) carries item keys only, no variant. `resolveLook` therefore uses the default variant of each catalog item, so everyone with the same keys has the same colours. When the protocol adds variants, only `resolveLook` changes.
- The secondary band of `spec/13` §5 has no channel in the catalog (`PaletteChannel`), so it is not swapped.
- A look is baked only when every sheet of its plan loaded. If one sheet is missing (404) or has another size than 192 x 832, the look is marked failed, one `report` line names the file, and the avatar keeps the grey default. Nothing else is substituted.
- Recoloured and mirrored layers are cached by file, mirror flag and channel choices (`itemKey + variant`), at most 48 entries (`PREPARED_LAYER_LIMIT`, about 31 MB), oldest dropped first. This bound is not in the spec; it keeps memory flat when many looks pass through.
- Memory per baked look: 192 x 832 x 4 B = 0.64 MB. After a texture expires, the same look is baked again when someone needs it.
- `BakeQueue` counts only real bakes against the budget. A look that still waits for sheets, or that failed, costs nothing.
- Surfaces come from an injected `createSurface`; the scene passes `document.createElement("canvas")`. Tests pass a fake canvas (`test/look/fake-canvas.ts`).

## Testing

`test/look/`: sheet and animation constants from the spec, layer order and fullBody, palette swap on synthetic ramps, mirroring of rows, bake order and layer cache, grey default pixels, queue budget, texture reference count and 60 s expiry with explicit clock values, look key vectors.
