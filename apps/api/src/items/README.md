# Items API

Purpose: REST endpoints for the item catalog (`GET /v1/items`, `GET /v1/items/:itemKey`), a space's placed/stored items (`GET /v1/spaces/:spaceId/items`), and a space's purchase history (`GET /v1/spaces/:spaceId/purchases`, F-ECO-04).

## Files

| File | Responsibility |
| --- | --- |
| `items.controller.ts` | `ItemsController`: validates params/query with `contract(...)` and delegates to `@xom/services` (`listItems`, `getItem`, `listSpaceItems`, `listSpacePurchases`). |
| `items.module.ts` | `ItemsModule`: NestJS module registering `ItemsController`. |
