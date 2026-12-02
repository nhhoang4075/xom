# Catalog

Purpose: the static catalog of items that can be bought or given to an avatar. These arrays are the source of truth for seeding the `items` table (`packages/db`). Furniture (`items.ts`) is placed in a space; wearables (`wearables.ts`) dress the avatar and are paid from the personal wallet. Both are plain data with a few lookup helpers; there are no tests in `test/` for this folder.

## Files

| File | What it holds |
| --- | --- |
| `items.ts` | `FURNITURE_ITEMS` (furniture only), `ITEMS_BY_KEY`, `getFurniture(itemKey)`, `shopItems(level)`. |
| `wearables.ts` | `WEARABLE_ITEMS`, `WEARABLES_BY_KEY`, `getWearable(itemKey)`, colour tables (`SKIN_TONES`, `HAIR_COLORS`, `IRIS_COLORS`, `CLOTH_COLORS`, `KEY_RAMPS`, `PALETTES`), `OPTIONAL_LAYERS`, `DEFAULT_LOOK`. |

## Notes

- `itemKey` is a stable snake_case key and is never reused or renamed. To withdraw an item, set `retired: true`; owned items stay owned. `retired` stops the sale but keeps the key.
- Prices in Xu are proposals and will be rebalanced after beta. `price: null` means not for sale (available only from a template). For wearables, `price: 0` means free for everyone.
- Furniture: `footprint` is in tiles (1 tile = 32 px). `placement` is `floor` or `wall` (a wall item hangs on the top edge of its cell). `walkable` items (rugs) can be walked over. `utility` points count once per `function`; `scenery` points count at most 3 copies per `itemKey`. `limit` caps copies per space (`perSpace`) or per zone (`perZone`); no limit when missing. `upgradePrices` gives the cost of levels 2, 3 and so on (document shelf). `hourlyPrice` is the running fee taken from the fund (recorder). `builtin` items are placed by the template; `removable: false` items (document cabinet, calendar) cannot be stored.
- Wearables: each item belongs to one `layer` (`body`, `skin`, `eyes`, `hair`, `top`, `bottom`, `shoes`, `accessory`). `palette` names the colour channel (`skin`, `hair`, `iris`, `primary`) or is `null` for a fixed colour baked into the image. Colours are not in the image files: a palette channel swaps the source colours (`KEY_RAMPS`) for the chosen variant's ramp of four shades. `mirrorRight: false` means a separate image exists for the right-facing side (asymmetric item). `hasBack` means a `-back.png` drawn behind the body (long hair, backpack). `fullBody` on `top` hides the bottom layer. `skin` has no image (`noSheet`); it only supplies the palette for body. `source` is the asset origin for the credits page (`limezu` or `xom`).
- Image path for a wearable: `avatars/<layer>/<item-key-kebab>.png` (plus `-back.png` when `hasBack`).
- `OPTIONAL_LAYERS` are the layers that may be empty in a look; `bottom` may be empty only when `top` is `fullBody`.
- `DEFAULT_LOOK` is the look of a new avatar. The official shape of the look is fixed in `packages/protocol`.
- Item display names (`name`) are end-user text in Vietnamese and are kept in Vietnamese.

## Testing

No tests in this folder.
