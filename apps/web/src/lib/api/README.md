# lib/api

REST client for `apps/api`.

## Files

| File | Responsibility |
| --- | --- |
| `client.ts` | `request` and `ApiError`: adds the Bearer token, parses JSON, turns errors into `ApiError`, and refreshes once on a 401 outside `/auth/*`. |
| `access-token.ts` | `AccessTokenStore`: keeps the access token in memory only and refreshes it through `POST /auth/refresh`. |
| `endpoints.ts` | `api`: typed functions for JSON REST endpoints, including Web Push subscription registration and deletion. `GET /photos/*key` is used as an image URL through `photo.ts`. |

## Rules

- The access token is kept in memory only, never in localStorage or sessionStorage (spec/05 section 2).
- The refresh cookie `xom_rt` has Path `/v1/auth`, so only `/auth/*` requests send it.
- A refresh happens about 60 seconds before the token expires. One tab runs one refresh at a time. Across tabs the refresh is serialised with the Web Locks API (`navigator.locks`, name `REFRESH_LOCK_NAME`), so no tab sends a cookie that was already rotated. Without Web Locks, the refresh is shared only inside the tab; the server gives a 30 second grace period for rotated refresh tokens.
- `createSpace` sends a random `Idempotency-Key`; `buyWearable` sends the key its caller keeps for one confirmation.
- `API_URL` comes from `NEXT_PUBLIC_API_URL` and defaults to `http://localhost:3001`.
- `photoUrl` builds its image URL from `API_URL` and follows the API's signed read redirect.
- `startEmail` sends the email sign-in form's Turnstile token as `humanCheckToken`. When `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is empty, the web app sends `dev` for the local fake HumanCheck adapter.

## Testing

`apps/web/test/access-token.test.ts`, `apps/web/test/client-logic.test.ts` and `apps/web/test/notifications/notification-api.test.ts`.
