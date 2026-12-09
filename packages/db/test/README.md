# Database tests

Purpose: contract tests of the schema, the seed and the migrations against real Postgres. They check what the constraints and triggers promise, not what the services do with them.

## Files

| File | What it covers |
| --- | --- |
| `db.test.ts` | Schema constraints (checks, unique keys, composite foreign keys, the ledger and owner triggers), the item seed and the migration SQL. |
| `avatar-look-migration.test.ts` | Migration `0014`: migrates a database to `0013`, inserts old-shape looks and wearable items, then applies `0014` and checks the looks, the retired and moved items, the untouched `user_items` and the `look_layer` enum. |
| `database-schema.test.ts` | `DATABASE_SCHEMA`: name validation, `search_path` on every pooled connection, statements landing in the schema, `public` when unset. Owns the database `xom_test_dbschema`. |

## Database

- The suite owns the database `xom_contract_test` by default. It is recreated on each run and dropped when the suite ends.
- `TEST_DB_NAME` overrides the name. Use a different name per worktree when tests run in parallel.
- `TEST_DATABASE_ADMIN_URL` (default `postgres://localhost:5432/postgres`) must be allowed to `CREATE DATABASE`.
- Never point these tests at the development database.

## Notes

- Several cases document the failure they expect, with the SQLSTATE: a duplicate primary key gives `23505`; a short item key (under 8 characters) gives `23514`; an invalid enum input gives `22P02`.
- There is no single-migration runner: `runMigrations` applies the whole folder, so the test runs the SQL file directly.
- The item seed test adds one temporary wearable sample (`outfit_test_hat`) to check retirement.
- `avatar-look-migration.test.ts` owns the database `${TEST_DB_NAME}_look_migration` and builds its `0013` state from a temporary copy of the migration folder cut before `0014`.

## Testing

`bun test packages/db` from the repo root. Part of `bun run check`.
