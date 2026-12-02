# Auth tests

Purpose: suites for `src/auth/`. The use-case rules are in `src/auth/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `google.test.ts` | Postgres, suffix `auth_google` | Google login, including a wrong nonce (state replayed from another browser) and a tampered state. |
| `magic-link.test.ts` | Postgres, suffix `auth_magic_link` | Magic link request limits and single-use consumption. |
| `refresh-tokens.test.ts` | Postgres, suffix `auth_sessions` | Refresh-token rotation, the grace window, reuse outside it (whole family revoked), access tokens of another audience, logout. |
| `redirect-path.test.ts` | none | `safeRedirectPath`, a pure function. |

## Notes

- The expected next refresh token is computed in the test with HMAC-SHA256 and base64url, independently of the code under test (`spec/05` §2).
- A JWT signed with the same key but another audience (OAuth state, cursor) is refused as an AccessToken.

## Testing

`bun test packages/services/test/auth`, or `bun run check`.
