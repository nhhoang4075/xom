# Shared helper tests

Purpose: suites for `src/shared/`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `cursor.test.ts` | none | Signed pagination cursors (`spec/05` §4): round trip of `(sortKey, id)`; a change of any single character is `validation_failed`; garbage, unsigned and wrong-key cursors are refused; a cursor of one list is refused by another list. |

Idempotency tests are in `../idempotency.test.ts`, at the root of the services test folder.

## Testing

`bun test packages/services/test/shared`, or `bun run check`.
