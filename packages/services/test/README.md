# Service tests: shared setup

Purpose: the suites of `packages/services`, which run against real Postgres, and the fixtures they share.

## Files

| File | What it provides |
| --- | --- |
| `setup.ts` | `useServices(suffix)`: registers `beforeAll`/`afterAll` for one suite with its own database, a fake clock, mailer and identity provider, a `Deps` object and helpers. `deps` is filled in `beforeAll`, so read it only inside tests. |
| `db.ts` | `runMigrationsFor(suffix)` recreates the suite's database and runs the migrations; `dropDatabaseFor(suffix)` drops it after the connections close. |
| `fixtures.ts` | `makeUser`, `makeSpace`, `seedTestItems`, `attachBoardPage` (a page with the same id as the Board, like the migration makes): rows inserted straight through the schema, for suites that test one use case without going through the others. |
| `idempotency.test.ts` | Idempotency reservation and replay (`src/shared/idempotency.ts`). |
| `files/` | `files.test.ts`: create and complete with the 25 MB, type, magic bytes and quota errors, list with `q` (`%`, `_` and `\` are plain characters), cursor and trash, quota (1 GB at xóm levels 1 and 2, 3 GB from level 3, read from that xóm's own fund), download and `file_opens`, delete and restore permissions, isolation between xóm (a file of another xóm is 404 for its owner, admin and members and never listed), and `purgeExpiredFiles` (30 days after deletion, 24 hours for a pending upload, the boundaries, the freed quota and more rows than one batch). |
| `notifications/` | Own-row access, cursor pagination, supported kinds, unread counts, and read-only timestamp updates. |
| `auth/`, `economy/`, `media/`, `shared/`, `social/`, `spaces/`, `users/`, `world/` | One folder per use-case folder of `src/`. |

## Database per suite

- `setup.ts` and `db.ts` name the database `${TEST_DB_NAME ?? "xom_services_test"}_${suffix}`. Each suite therefore has its own database and suites in one run do not share one.
- The `suffix` must be unique per test file.
- `TEST_DATABASE_ADMIN_URL` (default `postgres://localhost:5432/postgres`) must be allowed to `CREATE DATABASE`.
- Suites drop their database at the end, so a finished run leaves nothing behind.
- Set `TEST_DB_NAME` per worktree when tests run in parallel. Never point the tests at the development database.

## Helpers

- `useServices` returns `deps`, `clock`, `mailer`, `media`, `collab` (a `FakeCollabGateway`: connection counts, `reachable`, recorded copies), `identity`, `objectStore`, `signUp` and `codeOf`.
- `codeOf(promise)` resolves to the `AppError` code the promise rejects with, `other:...` for any other error, or "no error" when it resolves.
- `signUp(label)` signs a new user in through the magic-link flow and returns the result with the email.

## Testing

`bun test packages/services` from the repo root, or `bun run check`.
