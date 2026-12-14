# 13 · Layered characters (Avatar)

> Scope: avatar pictures and animations, the look layers (`Look`, `LookLayer`, `LookPart`), the wearable catalog (`wearable`), how layers are composed in Phaser 4.
> Overall style (pixel art drawn at 16, displayed at 32, 3/4 angle) and reasons for the choice: `12-world.md` section 1.
> Catalog as code: `packages/core/src/catalog/wearables.ts`. Preview: `design/world-preview.html` (section "Nhân vật ghép lớp" (Layered characters)).

## 1. Frame

| Item | Art (source) | World (after build ×2) |
|---|---|---|
| Frame | 16 × 32 | 32 × 64 |
| Anchor point | Middle of the feet: (8, 31) | `setOrigin(0.5, 1)` |
| Avatar position `x, y` | — | Coincides with the anchor point (middle of the feet) |
| Visible part | ~ y 4 → 31 (27 px), ~ 10–12 px wide | ~ 54 px tall (~1.7 tiles) |
| Head | x 3–12, y 5–15 (10 × 11) | Big head, ~ 2.7 heads of height |
| Collision box (feet) | 10 × 6 | 26 × 14, project owner changed it from 28 to 26 on 03/12/2026 (`_decisions.md`): `body.setSize(26, 14).setOffset(3, 50)` |
| Hat, tall hair area | y 0 → 4 | Allowed, does not overflow the frame |

There are no oversized frames in v1. An item that does not fit 16 × 32 is redrawn to fit.

## 2. Directions and animations

Directions follow `DIRS`: `down`, `left`, `right`, `up` (exactly this order in the spritesheet).

| Animation | Directions | Frames | Speed | Loop | Used when | Priority |
|---|---|---|---|---|---|---|
| `idle` | 4 | 4 | 4 frames/s | yes | Standing still (gentle 1 px breathing) | P0 |
| `walk` | 4 | 6 | 10 frames/s | yes | Moving | P0 |


- **Talking** has no body animation: draw a glowing ring at the feet (see `12-world.md` section 6), so no layer has to draw extra frames.
- **Emotes** (Emote) use Microsoft Fluent Emoji 3D images above the head (`10-ui.md` §5). The list, in the order of keys 1–6: `wave` 👋, `heart` ❤️, `laugh` 😂, `thumbs_up` 👍, `thumbs_down` 👎, `party` 🎉 (`EMOTE_KEYS` in `packages/core`). World rejects any other `emoteKey`. The xóm's own set at level 2 (F-WLD-12) waits for F-GAM-01.
- The bob while walking applies to every layer equally: `walk` frames 1–6 shift the body down by `[0, 1, 0, 0, 1, 0]` art px; `idle` frames 1–4: `[0, 0, 1, 1]`. Every layer draws exactly this shift, otherwise the hair will "float".
- At `mid` zoom only frames 1 and 4 of `walk` may be played; at `far` the avatar is a dot (`12-world.md` section 6).

## 3. Standard spritesheet layout

Each layer (each style and each colour variant, §4, §5) is **one PNG file with the same layout**: 6 columns × 13 rows of frames.

| Row | Animation | Direction | Frames used (columns) | Has pictures in the current set |
|---|---|---|---|---|
| 0 | idle | down | 4 | yes |
| 1 | idle | left | 4 | yes |
| 2 | idle | right | 4 | no (mirrored from row 1) |
| 3 | idle | up | 4 | yes |
| 4 | walk | down | 6 | yes |
| 5 | walk | left | 6 | yes |
| 6 | walk | right | 6 | no (mirrored from row 5) |
| 7 | walk | up | 6 | yes |
| 8 to 12 | unused | | | no, left empty and ignored |

- Source file size: 96 × 416 art; after build ×2: 192 × 832 px. Spare frames are left transparent.
- Phaser frame index = `row × 6 + column`.
- **Mirroring the right direction**: every file leaves the `right` rows (2, 6) empty; at composition time, the `left` row is mirrored horizontally frame by frame into the `right` row (`mirrorRightRows` in `packages/world-view/src/look/bake.ts`). No item sets a no-mirror flag: asymmetric items (hair parting) currently mirror along.
- **No back part** (`-back`): hair and outfit are a single image per layer, drawn after the body (§4).

## 4. Layers and draw order

`LOOK_LAYERS` = `body`, `outfit`, `hair` (draw order from bottom to top).

| Layer | Meaning | Required | Colour variants |
|---|---|---|---|
| `body` | Bare body **with eyes** in one layer (head, neck, arms, legs). Three skin tones are three styles `body_01` to `body_03` | yes | no |
| `outfit` | A complete outfit (top, bottom, shoes, accessories in one image), pre-coloured | yes | yes |
| `hair` | Hairstyle, pre-coloured | no (bald head: `null`) | yes |

An item in the catalog is a **style** (`itemKey`: `body_01`, `outfit_05`, `hair_12`); each style of `outfit` and `hair` has **colour variants** (`variant`: `"01"`, `"02"` …), each variant a separate image file (§5).

Draw order (bottom → top), the same for every direction; differences by direction are already in the picture of each row:

| # | Draw | Example difference by direction |
|---|---|---|
| 1 | `body` | The eyes are already in the body image, differing by direction like the picture of each row |
| 2 | `outfit` | Shirt hem, sleeves, trouser legs cover the corresponding part of the body |
| 3 | `hair` | Row `up`: hair covers the whole nape |

**Constraints so every layer fits the frame**:
1. Same 6 × 13 layout, same 16 × 32 frame, same anchor point (§1, §3).
2. Follow the bob table exactly (§2): every layer shifts the same amount in the same frame, otherwise the hair will "float".
3. No key colours: the colour of each variant is decided by the image (§5).
4. In the current set draw only rows 0, 1, 3, 4, 5, 7; leave other rows transparent (§2, §3).
5. `bun run assets:build` stops when a source file is not 96 × 416; the test `packages/world-view/test/look/catalog-art.test.ts` (runs when `assets-private/avatars` exists) checks that the catalog matches the file list exactly, every file is 96 × 416, and only the rows in §3 have pictures.

## 5. Colour variants (no recolouring at run time)

**There is no palette swap.** The original version of this section (key colour ramps, recolouring with `getImageData`) has been replaced: the character set the project owner drew in Sprite Lab has no key colour ramps, so each colour is a pre-drawn image file (`_decisions.md`, 02/12/2026).

| Layer | Styles | Variants per style | Files |
|---|---|---|---|
| `body` | 3 (`body_01` to `body_03`) | none | 3 |
| `outfit` | 12 | 3 to 10 | 53 |
| `hair` | 24 | 7 | 168 |

- The figures are the real number of files in `assets-private/avatars/` on 02/12/2026; the catalog `packages/core/src/catalog/wearables.ts` and the test `catalog-art.test.ts` keep them in step. Style numbering has gaps (for example `outfit_06`, `hair_05`, `hair_22` do not exist): the number is the number in the source set, not renumbered.
- Variants are numbered `"01"`, `"02"` … contiguously from `"01"` within each style. `variant` is a two-digit string.
- Layer composition loads only the exact files of the Look needed (§8), so adding variants does not burden people who do not use them.
- Composition results are cached by `lookKey` (§6); each row-mirrored layer must be cached by file name (one file is one style and one variant).

## 6. `Look`: look data

Stored in `users.look` (jsonb), sent in the snapshot and on change. Zod schema: `Look` and `LookPart` in `packages/protocol/src/primitives.ts`. `{}` in `users.look` means not yet chosen (onboarding).

```ts
type LookPart = { itemKey: string; variant: string }; // variant: the style's variant number, "01", "02" … (§5)
type Look = {
  body: { itemKey: string }; // no variant: the three skin tones are three styles body_01 … body_03
  outfit: LookPart;
  hair: LookPart | null; // null: bald head
};
```

Example:

```json
{
  "body": { "itemKey": "body_02" },
  "outfit": { "itemKey": "outfit_01", "variant": "03" },
  "hair": { "itemKey": "hair_02", "variant": "05" }
}
```

| Rule | Details |
|---|---|
| Server-side check | Each part: the item exists, `kind: 'wearable'`, `layer` matches the field name, `variant` exists in the item (a `body` item has no `variant`); an item with `price > 0` must be in the user's `user_items`. If wrong, `PUT /me/look` returns an error and saves nothing; reading a stored Look replaces a wrong layer with that layer's default. Pure rule: `checkLook` in `packages/core/src/rules/look.ts`; reading `users.look` into a valid Look: `lookOf` in `packages/services/src/users/look.ts` |
| Price | Set per style in §7 and `wearables.ts` (project owner, 13/12/2026, `_decisions.md`): bodies and the starter set are free, the other styles cost 30 to 150 Xu |
| Default on account creation | Each layer picks a free style and a variant by a hash of `userId` (`fnv1a("userId:layer")`, `fnv1a("userId:layer:variant")`), so a crowd does not look identical; `hair` by default always has hair; the user edits it on the Look screen |
| Buying items | Buying a `wearable` item with the personal Xu wallet → `user_items`; **buy once, use every colour variant** of that style. Personal Xu only (never the xóm fund), no level requirement, no refund and no resale (`POST /me/purchases`) |
| Styles that became paid | A user whose stored look wore a style when it became paid owns it: a migration inserts `user_items` (no ledger entry) for those parts, so their look stays valid |
| Sent over the network | The Look travels with the avatar in the snapshot; on change, world broadcasts it to the whole space (message name decided by `04-realtime.md`). The Look is not sent in per-tick deltas |
| Cache key | `lookKey = "look:" + fnv1a(normalised JSON of the Look)`. Two people with the same Look share a texture |
| Item removed from the catalog | Do not delete the `itemKey` (keys are stable forever); mark `retired: true`, people who own it can still wear it, no longer sold. The character set change of 02/12/2026 applied exactly this rule to every old item: migration `0014` marked them `retired` and moved them to the nearest new layer (no row deleted) |

## 7. Initial catalog

Counts (per-item details in `wearables.ts`; how files are counted in §5):

| Layer | Styles | Colour variants per style | Sheet files | Price (Xu) |
|---|---|---|---|---|
| `body` | 3 (three skin tones) | none | 3 | 0 |
| `outfit` | 12 | 3 to 10 | 53 | 0 for the starter set, 60 to 150 for the rest |
| `hair` | 24 | 7 | 168 | 0 for the starter set, 30 to 100 for the rest |

v1 total: 39 styles, 224 sheet files (drawn). Prices decided by the project owner on 13/12/2026 (`_decisions.md`). Price reference: focus session 1 Xu/5 minutes ≈ 12 Xu/hour. Rebalance after beta.

| Styles | Price (Xu) |
|---|---|
| `body_01` to `body_03` | 0 |
| Starter outfits `outfit_01` to `outfit_04` | 0 |
| Starter hair `hair_01`, `hair_02`, `hair_03`, `hair_04`, `hair_06`, `hair_07`, `hair_08`, `hair_09` | 0 |
| `hair_10` to `hair_13` | 30 |
| `hair_14` to `hair_17` | 50 |
| `outfit_05`, `outfit_07` | 60 |
| `hair_18` to `hair_21` | 70 |
| `outfit_11`, `outfit_14` | 80 |
| `outfit_16`, `outfit_19`, `hair_23` to `hair_26` | 100 |
| `outfit_20` | 120 |
| `outfit_21` | 150 |

## 8. Composing layers at run time (Phaser 4)

```
Look ──► lookKey ──► texture exists? ──yes──► sprite.setTexture(lookKey)
                         │ no
                         ▼
          load each layer's sheet (ImageBitmap cache by file)
          mirror left row → right for each layer (cache by file)
          draw at most 3 steps in turn (section 4) into a 192 × 832 canvas
          textures.addSpriteSheet(lookKey, canvas, { frameWidth: 32, frameHeight: 64 })
          create 13 anims `${lookKey}:walk-down`…
```

| Rule | Value (proposed) |
|---|---|
| One avatar = one `Sprite` | Do not use a Container of 3 sprites (3 draws, 3 anim updates) |
| Composition queue | At most 2 Looks per frame; while waiting the avatar is not drawn (name tag only) and fades in over 160 ms once baked. If a sheet is missing the avatar shows the grey figure and logs one line naming the file |
| Shared textures | Reference counted by `lookKey`; after 60 seconds with no users, `textures.remove` and delete the anims |
| Memory | 192 × 832 × 4 B ≈ 0.64 MB per Look; 50 Looks ≈ 32 MB of GPU. If needed: pack into 2048 × 2048 `DynamicTexture` pages (20 Looks per page) for better batching |
| Composition time | ~2–5 ms per Look on a mid-range laptop (re-measure); can move to `OffscreenCanvas` in a worker later |
| Filtering | `pixelArt: true`: nearest. Sheets are already upscaled ×2 at build, no upscaling at run time |
| Overview | Does not use Look textures; uses a shared dot |
| Look screen (React) | Uses the same composition function (pure canvas, located in `packages/world-view/src/look/bake.ts`), draws the preview with canvas 2D, no Phaser needed |

The composition function is pure canvas, independent of Phaser, so it serves the preview, the Look screen and share cards (Recap).

## 9. Assets: file names, location, license

| Thing | Path |
|---|---|
| Source sheets (16 art) | `assets-private/avatars/<layer>/<layer>-XX-YY.png` (`XX` style number, `YY` variant number; `body` has no `YY`: `body/body-01.png`) |
| Listing | `assets-private/avatars/manifest.json` (16 × 32 frame, 6 columns × 13 rows, per file: layer, key, source, style, variant) |
| Built sheets (×2) | `apps/web/public/world/avatars/<layer>/<layer>-XX-YY.png` (dev); R2: `avatars/<layer>/<layer>-XX-YY.png` |
| Emote icons | Use the same six Microsoft Fluent Emoji 3D images as the picker (§2). Check the upstream LICENSE and include its license and copyright notice before adding assets. |

- File name = `itemKey` with `_` replaced by `-`, plus `-YY` (for example `hair_26` variant `07` → `hair/hair-26-07.png`). **One file per style and per colour variant**: colour does not change at run time (§5).
- License: the layer set is taken from the LimeZu Character Generator (`Body_XX`, `Outfit_XX_YY`, `Hairstyle_XX_YY`) and modified with Sprite Lab, under the LimeZu license (use and modification allowed, **do not distribute original files**, **credit**). Therefore `assets-private/` is not in the public repo. Layers the team draws from scratch record the author in `ASSETS-CREDITS.md`. Do not mix LPC layers (CC-BY-SA/GPL).
- Each item in `wearables.ts` has a field `source: 'limezu' | 'xom'` to build the credits page automatically (current set: `limezu`).

## 10. Body shape (decided) and work waiting on the paid set

**Decided (18/10/2026):** the "Cao hơn" (Taller) shape = legs +2 px, torso +1 px compared with the original LimeZu character (height 22–23 → 25–26 art px), the same amount in all 4 directions. A uniform outline in one colour `#3a3a50` (the outline colour of LimeZu wall tiles).

Existing tools and data:

| Thing | Where |
|---|---|
| Stretching algorithm (insert rows, uniform outline, merge 2 px bottom outlines, side stride splayed diagonally) | `design/reshape.js` |
| Sprite Lab: before/after comparison, per-frame pixel editing, mirror Left → Right, export/import JSON | `design/sprite-lab.html` (open over http) |
| The Alex version the project owner hand-edited (22 frames, level `2,1,1`) | `assets-private/sprite-edits/alex-l2-t1-outline.json` (not in the repo: contains LimeZu pixels) |

Notes from the hand edit: the body form (proportions, legs, arms) is now as intended; patterned shirts (Alex's checks, seen from behind) cannot be made to look good automatically, **outfits will be redrawn by hand** on the standard body form.

**Update 02/12/2026:** the project owner has drawn the character set in Sprite Lab (`design/sprite-lab.html`, `design/reshape.js`) as three pre-coloured layers `body`, `outfit`, `hair` (§4, §5). Steps 1 to 5 below are the old plan (8 layers, recolouring by key colour ramps), no longer applicable; kept as history. Reason and cost: `_decisions.md`, section "The character consists of three pre-coloured layers".

**Next work once the paid Modern Interiors + Character Generator arrive** (the itch.io transaction is pending):

1. Unzip into `assets-private/`, check the layer structure (Bodies, Eyes, Outfits, Hairstyles, Accessories), normalise sheet sizes to the layout of section 3.
2. Switch `reshape.js` to multi-layer mode: compute each frame's row insertion map **once on the Bodies layer**, then apply it identically to every outfit layer so the layers always match.
3. Run on the Bodies layer, compare with the edited Alex version (JSON above) to produce Xóm's **standard body form**; finish fixing with Sprite Lab (add a per-layer edit mode).
4. Outfits: plain layers use the automatic result; patterned layers are flagged automatically for manual redrawing; the edited parts are pre-composited into the atlas at build.
5. Update section 1 (height of the visible part), section 7 and `packages/core/src/catalog/wearables.ts` to the real layer set.

## Change history

| Date | Change |
|---|---|
| 17/10/2026 | v0.1: first version |
| 18/10/2026 | Added section 10: decided body shape, Sprite Lab tool, work waiting on the paid set |
| 02/12/2026 | Rewrote §1 to §9 for the Sprite Lab character set: three pre-coloured layers `body`, `outfit`, `hair`, no more recolouring by key colour ramps (§4, §5); new `Look` (§6); real catalog of 39 styles, 224 files, price 0 (§7); file names `<layer>-XX-YY.png` (§9); `right` rows left empty and mirrored. Decided by the project owner, see `_decisions.md` |
| 13/12/2026 | §2 and §9 specify the six shortcuts and shared Fluent Emoji 3D images (project owner decided, see `_decisions.md`) |
| 13/12/2026 | §6–§7: wearable prices, the starter set, the purchase rules and the grant for styles that became paid (project owner on #357, see `_decisions.md`) |
