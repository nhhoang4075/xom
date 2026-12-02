# Adapter scripts

Purpose: operator tools for the adapters package. Run from the repo root with `bun run keys:access-token`.

## Files

| File | Does |
| --- | --- |
| `gen-access-token-key.ts` | Prints a new Ed25519 private key as a JWK with a `kid`, for `ACCESS_TOKEN_KEYS`. The optional argument is the `kid`. |

## First key

```
ACCESS_TOKEN_KEYS='[<printed key>]'  ACCESS_TOKEN_CURRENT_KID=<kid>
```

## Rotation

1. Append the new key to the `ACCESS_TOKEN_KEYS` array and set `ACCESS_TOKEN_CURRENT_KID` to its `kid`.
2. Remove the old key only after every AccessToken signed with it has expired (15 minutes) and JWKS caches have refreshed (1 hour).

## Notes

- The output is a private key. Keep it in the host's environment variables, never in the repository (see `token-signer/`).
