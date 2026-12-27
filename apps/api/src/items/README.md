# Items API

Purpose: REST endpoints for the item catalog (`GET /v1/items`, `GET /v1/items/:itemKey`), a space's placed/stored items (`GET /v1/spaces/:spaceId/items`), and a space's purchase history (`GET /v1/spaces/:spaceId/purchases`, F-ECO-04). Owner/Admin can use the idempotent `POST /v1/spaces/:spaceId/purchases` endpoint to buy items into storage.

## Files

| File | Responsibility |
| --- | --- |
| `items.controller.ts` | `ItemsController`: validates params/query/body with `contract(...)` and delegates to `@xom/services` (`listItems`, `getItem`, `listSpaceItems`, `listSpacePurchases`, `createSpacePurchase`). |
| `items.module.ts` | `ItemsModule`: NestJS module registering `ItemsController`. |

The debit, item and publication record are created together. Without coordinates the item goes into storage. With coordinates the server checks the position (spec/12 §7.3) and the purchase rules of `checkPurchase`; a refused request changes nothing. A placed item is `503 unavailable` when the space template has no placement geometry (only `team_office` has it) or the item has no collision shape yet (`potted_plant`, `big_plant`, `floor_lamp`, `bench`, `sofa`), see [the question on #108](https://github.com/nhhoang4075/xom/issues/108#issuecomment-7720819892).
