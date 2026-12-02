# lib/design

Helpers that turn design-token names into CSS variable names.

## Files

| File | Responsibility |
| --- | --- |
| `token-variables.ts` | `tokenVariable(group, key)` returns `--xom-<group>-<key>` with dots in the key replaced by underscores. `tokenReference` returns the same name wrapped in `var(...)`. |

## Testing

Used by `apps/web/src/app/design/`. No dedicated test file.
