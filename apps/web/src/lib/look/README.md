# lib/look

Pure choices of the Diện mạo screen, over the wearable catalog of `@xom/core`.

## Files

| File | Responsibility |
| --- | --- |
| `look-options.ts` | `stylesOf(layer)` (free, not retired), `wearableStyles` (free plus owned paid), `shopStyles` (paid, not retired, bought ones included), `unownedParts` (paid parts of a look the user does not own), `withStyle` (keeps the colour when the new style has it), `withVariant`, `randomLook`, `sameLook`. Only `hair` may be empty. |
| `compose-look.ts` | `composeLook`: the composer shared by every figure on the page. |
| `portrait.ts` | `lookPortrait`: the head of a look as a 512×512 PNG; `HEAD_CROP` is the part of the frame it shows. |
| `coins.ts` | `formatCoins` (Vietnamese thousands separator), `coinsShort` (Xu missing for a price, never below 0). |

## Testing

`apps/web/test/look-options.test.ts` and `apps/web/test/wearable-shop-options.test.ts`.
