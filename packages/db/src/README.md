# Database client, migrations and seed

Purpose: open the Postgres connection, apply migrations and load the item catalog. The table definitions are in `schema/`.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `client.ts` | `createDb`, types `Db`, `Tx`, `DbOrTx` | Creates the Bun SQL + Drizzle connection. `DbOrTx` is anything that can run a query: the pool or an open transaction. |
| `migrate.ts` | `runMigrations` | Applies the Drizzle migrations in `../drizzle` to the database. Runs as a script when executed directly. |
| `database-schema.ts` | `resolveDatabaseSchema` | Reads and validates `DATABASE_SCHEMA`. |
| `index.ts` | re-exports `client.ts` and `schema/index.ts`, plus the `schema` namespace | Public entry point of `@xom/db`. |
| `schema/` | tables, enums, shared column helpers | See `schema/README.md`. |
| `seed/` | `seedItems` | Upserts the item catalog. See `seed/README.md`. |

## createDb

- Create one `createDb` per process and share it. Each call opens its own pool.
- `url` defaults to `DATABASE_URL`; when it is missing the call throws.
- `max` is the pool size, default 10.
- Returns `db`, the raw `client` and `close()`.

## runMigrations

- `url` defaults to `DATABASE_URL`; when it is missing the call throws.
- Uses one connection with `max: 1` and the advisory lock `74_656_001`. Several services that start together therefore never run migrations in parallel.
- The lock is released explicitly after a successful migration. If the migration throws, the unlock is skipped and closing the connection in `finally` releases the session lock.
- Migrations are read from `../drizzle`, relative to this file.

## Testing

Tested by `packages/db/test/db.test.ts`, which runs migrations against a fresh database.
