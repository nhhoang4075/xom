# User tests

Purpose: suites for `src/users/`. The rules are in `src/users/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `profile.test.ts` | Postgres, suffix `users_profile` | Profile reads and writes, handle rules, profile photo keys: other extensions (png, gif) refused, another user's key refused, object size and type checked. |
| `settings.test.ts` | none | `DEFAULT_USER_SETTINGS` covers every notification kind of the `spec/02` §6.4 matrix. |

## Testing

`bun test packages/services/test/users`, or `bun run check`.
