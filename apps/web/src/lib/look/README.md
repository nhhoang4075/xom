# lib/look

Pure choices of the Diện mạo screen, over the wearable catalog of `@xom/core`.

## Files

| File | Responsibility |
| --- | --- |
| `look-options.ts` | `stylesOf(layer)` (free, not retired), `wearableStyles` (free plus owned paid), `collectionStyles` (owned paid, retired included), `shopStyles` (paid, not owned, not retired), `unownedParts` (paid parts of a look the user does not own), `withStyle` (keeps the colour when the new style has it), `withVariant`, `randomLook`, `sameLook`. Only `hair` may be empty. |
| `coins.ts` | `formatCoins` (Vietnamese thousands separator), `coinsShort` (Xu missing for a price, never below 0). |

## Testing

`apps/web/test/look-options.test.ts` and `apps/web/test/wearable-shop-options.test.ts`.
