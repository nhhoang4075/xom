# Catalog

Purpose: the static catalog of items that can be bought or given to an avatar. These arrays are the source of truth for seeding the `items` table (`packages/db`). Furniture (`items.ts`) is placed in a space; wearables (`wearables.ts`) dress the avatar and are paid from the personal wallet. Both are plain data with a few lookup helpers. `test/catalog/wearables.test.ts` checks the wearable catalog; the furniture catalog has no test of its own.

## Files

| File | What it holds |
| --- | --- |
| `items.ts` | `FURNITURE_ITEMS` (furniture only), `ITEMS_BY_KEY`, `getFurniture(itemKey)`, `shopItems(level)`. |
| `wearables.ts` | `WEARABLE_ITEMS`, `WEARABLES_BY_KEY`, `getWearable(itemKey)`, `OPTIONAL_LAYERS`, `WEARABLE_PRICES` (Xu per paid style; a style not listed is free, spec/13 §7), types `LookLayer` and `WearableItem`. |

## Notes

- `itemKey` is a stable snake_case key and is never reused or renamed. To withdraw an item, set `retired: true`; owned items stay owned. `retired` stops the sale but keeps the key.
- Prices in Xu are proposals and will be rebalanced after beta. `price: null` means not for sale (available only from a template). For wearables, `price: 0` means free for everyone.
- Furniture: `footprint` is in tiles (1 tile = 32 px). `placement` is `floor` or `wall` (a wall item hangs on the top edge of its cell). `walkable` items (rugs) can be walked over. `utility` points count once per `function`; `scenery` points count at most 3 copies per `itemKey`. `limit` caps copies per space (`perSpace`) or per zone (`perZone`); no limit when missing. `upgradePrices` gives the cost of levels 2, 3 and so on (document shelf). `hourlyPrice` is the running fee taken from the fund (recorder). `rooms` limits an item to zones of those kinds (`ZoneKind`). `builtin` items are placed by the template; `removable: false` items (document cabinet, calendar, recorder) cannot be stored. The recorder is supplied by the team office template at level 1. Its proposed hourly fee remains deferred.
- Wearables (spec/13 §4, §7): the layers are `body`, `outfit` and `hair`. One item is one style: `body_01` to `body_03` (the three skin tones, bare body with eyes, no variant), `outfit_XX` and `hair_XX` with `variants` `"01"`, `"02"` and so on, one pre-coloured sheet each. There is no palette swap. `price` is 0 for every wearable: the owner will set prices later. `source` is the asset origin for the credits page (`limezu` for the Sprite Lab sheets, which come from the LimeZu Character Generator).
- The style and variant numbers are the files in `assets-private/avatars/<layer>/<layer>-XX-YY.png`, which are not in git. `packages/world-view/test/look/catalog-art.test.ts` compares the catalog with those files when they exist.
- A sheet path is `avatars/<layer>/<layer>-XX-YY.png` (`body` has `body-XX.png`). The right-facing rows are empty in every sheet and are mirrored from the left rows when the sheets are composed.
- `OPTIONAL_LAYERS` are the layers that may be empty in a look: only `hair`. `outfit` is required.
- The default look and the check of a look are in `src/rules/look.ts`, not here.
- Item display names (`name`) are end-user text in Vietnamese and are kept in Vietnamese.

## Testing

`bun test packages/core/test/catalog`: layers, key format, prices, variant numbering. Counts of styles and variants are compared with the art files in `packages/world-view`, not here, because `core` reads no files.
