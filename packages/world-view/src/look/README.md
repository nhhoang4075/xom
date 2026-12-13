# look

Purpose: turns a `Look` (body, outfit and hair, each a style and a variant) into one 192 x 832 sprite sheet, and keeps the baked sheets alive. Pure canvas and data code: nothing here imports Phaser. The Diện mạo screen uses the same functions through `@xom/world-view/look` (`spec/13-avatar.md` §8).

## Files

| File | What it does |
|---|---|
| `sheet-layout.ts` | Frame 32 x 64, sheet 6 x 13 frames = 192 x 832, source sheet 96 x 416, `frameIndex(row, column)` |
| `animations.ts` | `idle`, `walk` (frames, fps, loop, first row), `animationRow`, `animationFrames`, `animationKey`, the 8 `ANIMATION_REFS`, `MIRRORED_ROWS` |
| `look-key.ts` | `lookKey` = `look:` + fnv1a (from `@xom/core`) of the canonical JSON (two people with the same look share one texture), `canonicalLook` |
| `sheet-files.ts` | `sheetFile(layer, itemKey, variant)` = `<layer>/<item-key-kebab>[-<variant>].png`, `catalogSheetFiles()` for the build |
| `layer-plan.ts` | `layerPlan(look)`: the ordered draws (body, outfit, hair) with step number, layer, item key and file |
| `bake.ts` | `LookBaker.bake(plan)` composes the layers on a canvas; `mirrorRightRows`; `contextOf` |
| `grey-default.ts` | `bakeGreyDefault`: the grey shape shown when a look cannot be baked (a look that is only waiting is not drawn) |
| `bake-queue.ts` | `BakeQueue`: at most 2 bakes per frame (`BAKES_PER_FRAME`) |
| `texture-registry.ts` | `TextureRegistry`: reference count per look key, removal after 60 s unused |
| `fetch-sheet.ts` | `fetchSheetImage(url)`: one sheet as an `ImageBitmap`, `null` when the file is missing |
| `preview.ts` | `createLookComposer(assetsUrl)`: loads the sheets of a look and bakes it without Phaser; also the entry of `@xom/world-view/look` (frame size, `animationRow`) |
| `swatch.ts` | `swatchColours(pixels, count)`: the most used distinct colours of a frame, without the outline colours; `preview.ts` reads them per style and colour (`readSwatch`) |
| `sheet-library.ts` | `SheetLibrary`: loads each source sheet once through an injected loader; remembers missing files |
| `look-cache.ts` | `LookCache`: wires library, queue, baker and registry; the scene only calls `textureFor`, `acquire`, `release`, `step` |

## Rules and failure modes

- Layer order (`spec/13` §4): body, outfit, hair. A look without hair draws two steps. There is no palette swap and no back part: each colour is its own pre-coloured sheet, `<layer>/<layer>-<style>-<variant>.png` (`body/body-01.png`).
- Every sheet has its right-facing rows empty, so the left rows are flipped frame by frame into the right rows (idle, walk) before the layer is drawn. The drawn rows are 0, 1, 3, 4, 5 and 7; rows 8 to 12 of the sheet are reserved and unused (there are no `sit` or `wave` animations).
- The wire `Look` carries the variant, so there is no resolving step: `layerPlan` and `lookKey` read the `Look` as it is.
- A look is baked only when every sheet of its plan loaded. If one sheet is missing (404) or has another size than 192 x 832, the look is marked failed, one `report` line names the file, and the avatar keeps the grey default. Nothing else is substituted.
- Mirrored layers are cached by file (one file is one style and variant), at most 48 entries (`PREPARED_LAYER_LIMIT`, about 31 MB), oldest dropped first. This bound is not in the spec; it keeps memory flat when many looks pass through.
- Memory per baked look: 192 x 832 x 4 B = 0.64 MB. After a texture expires, the same look is baked again when someone needs it.
- `BakeQueue` counts only real bakes against the budget. A look that still waits for sheets, or that failed, costs nothing.
- Surfaces come from an injected `createSurface`; the scene passes `document.createElement("canvas")`. Tests pass a fake canvas (`test/look/fake-canvas.ts`).

## Testing

`test/look/`: sheet and animation constants from the spec, layer order, mirroring of rows, the catalog against the art files (`catalog-art.test.ts`, skipped without `assets-private/avatars`), bake order and layer cache, grey default pixels, queue budget, texture reference count and 60 s expiry with explicit clock values, look key vectors.
