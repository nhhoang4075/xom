# Catalog seed

Purpose: copy the code item catalog into the `items` table. The code is the source of truth; the table is a copy that other rows point at.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `items.ts` | `seedItems`, `loadCatalogRows`, `furnitureToRow`, `wearableToRow`, type `WearableLike` | Maps the furniture and wearable catalogs of `@xom/core` to `items` rows and upserts them. |

## Rules

- Every catalog entry is upserted by `item_key`.
- An entry marked `retired: true`, or a row whose key no longer exists in code, gets `retired_at`. Rows are never deleted, so existing `space_items` stay valid.
- The first retirement time is kept: `retired_at` is not overwritten on later runs.
- A duplicate `itemKey` inside the catalog throws.
- `seedItems` returns the number of upserted rows and the number of newly retired rows.
- A furniture entry's number of levels is 1 plus the number of upgrade prices. Extra fields (sprite, tags and so on) go to the `data` column.
- A wearable without a `layer` throws.
- If `wearables.ts` does not exist yet, `loadCatalogRows` seeds only the furniture and logs a warning.
- The wearable catalog is one row per style (`body_01`, `outfit_01`, `hair_01`); the variants of a style are in `data.variants`. After `0014_avatar_look_layers.sql` the old keys are already retired and the first seed adds the new keys.

## Running

`bun run --filter @xom/db seed` with `DATABASE_URL` set. Run it after migrations, at every deploy.

## Testing

Covered by `packages/db/test/db.test.ts`.
