# Items API

Purpose: REST endpoints for the item catalog (`GET /v1/items`, `GET /v1/items/:itemKey`), a space's placed/stored items (`GET /v1/spaces/:spaceId/items`), and a space's purchase history (`GET /v1/spaces/:spaceId/purchases`, F-ECO-04). Owner/Admin can use the idempotent `POST /v1/spaces/:spaceId/purchases` endpoint to buy items into storage.

## Files

| File | Responsibility |
| --- | --- |
| `items.controller.ts` | `ItemsController`: validates params/query/body with `contract(...)` and delegates to `@xom/services` (`listItems`, `getItem`, `listSpaceItems`, `listSpacePurchases`, `createSpacePurchase`). |
| `items.module.ts` | `ItemsModule`: NestJS module registering `ItemsController`. |

The draft rejects otherwise eligible new requests with coordinates using `503 unavailable`. The ledger, item, and publication record are created together for a storage purchase. Purchase-time placement awaits [the slot decision](https://github.com/nhhoang4075/xom/issues/108#issuecomment-7705140114) and [the asset or first-release scope decision](https://github.com/nhhoang4075/xom/issues/108#issuecomment-7720819892).
