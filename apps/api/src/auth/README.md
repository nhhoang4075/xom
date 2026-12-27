# Auth feature

Purpose: guest entry, sign-in by email magic link or Google, session refresh, logout, and the public keys other services use to check access tokens. Spec: `spec/05-api.md` §2 and §8 (auth group).

## Files

| File | Responsibility |
| --- | --- |
| `auth.controller.ts` | `/v1/auth` endpoints and the Google `nonce` cookie `OAUTH_COOKIE` (`xom_oauth`). |
| `jwks.controller.ts` | `GET /.well-known/jwks.json`: the EdDSA public keys (`kty: OKP`, `crv: Ed25519`, `alg: EdDSA`) by `kid`. Not under `/v1`. Cached for 1 hour. |
| `auth.module.ts` | Lists both controllers. |

## Endpoints

| Route | Behaviour |
| --- | --- |
| `POST /v1/auth/guest` | Creates a no-email temporary User, enters the requested public xóm with role `guest`, sets the refresh cookie and returns the standard auth result. 60/minute/IP. |
| `POST /v1/auth/email/start` | Sends a magic link and always answers 202, so nobody can learn whether an address exists. Over the per-address limit it still answers 202 but sends no mail. |
| `POST /v1/auth/email/verify` | Exchanges the magic-link token for a session: sets the refresh cookie and returns the auth result (access token and user) plus `redirectPath`. |
| `GET /v1/auth/google/start` | Stores the `nonce` in `xom_oauth` (10 minutes, path `/v1/auth/google`) and redirects with 302 to Google. |
| `GET /v1/auth/google/callback` | Google's return. Success sets the refresh cookie and redirects to the web. Failure redirects to `/login?error=<code>`, because this is a browser navigation, not JSON. The `xom_oauth` cookie is cleared on every call. |
| `POST /v1/auth/refresh` | Rotates the refresh cookie and returns a new access token. Reusing a rotated token inside the grace window gets the next token; reuse after the grace window revokes the whole chain (spec/05 §2). |
| `POST /v1/auth/logout` | Revokes the whole refresh chain, clears the cookie and answers 204. |

The `refresh` and `logout` checks (the exact `Origin` and the `xom_rt` cookie) are done by `AuthGuard` before the handler runs. Expired guest AccessTokens and RefreshTokens are refused.

## Notes

- The Google callback is a top-level navigation from Google, so the Lax cookie is sent. That is why the failure path redirects instead of returning JSON.
- The web calls `/auth/refresh` on page load to get an access token.
- `POST /v1/auth/email/start` checks `humanCheckToken` with the `HumanCheck` port before anything else about the email. A missing or refused token is `human_check_failed` (400), so it says nothing about which emails have accounts.

## Testing

`test/api.test.ts` covers the magic-link flow, the redirect filter, the cooldown, the Google flow with a foreign state, the cookie attributes, and an EdDSA token verified against the JWKS. Guest service behavior is covered in `packages/services/test/auth/guest.test.ts`.
