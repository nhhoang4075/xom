# Auth use cases

Purpose: sign-in and session use cases: Google login, magic link, guest entry, refresh-token rotation, access tokens and logout. Nothing here knows HTTP; the api app sets and reads the cookies.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `access-tokens.ts` | `issueAccessToken`, `verifyAccessToken`, `authResult`, `ACCESS_TOKEN_AUDIENCE` | Signs and checks AccessTokens. |
| `google.ts` | `startGoogleLogin`, `finishGoogleLogin`, `OAUTH_STATE_AUDIENCE` | Google OAuth start and callback. |
| `guest.ts` | `enterAsGuest`, `GuestEntryOutcome` | Creates a no-email temporary User and `guest` membership in a public xóm, then starts the standard session. |
| `human-check.ts` | `assertHuman` | Refuses a missing or rejected bot-check token with `human_check_failed`. |
| `login.ts` | `upsertUser`, `finishLogin`, `LoginOutcome` | Shared end of every login: find or create the user, then start a session. |
| `logout.ts` | `logout` | Revokes the session of the cookie. |
| `magic-link.ts` | `requestMagicLink`, `consumeMagicLink` | Email sign-in. |
| `redirect-path.ts` | `safeRedirectPath` | Open-redirect guard for the page to open after login. |
| `refresh-tokens.ts` | `createSession`, `refreshSession`, `revokeSession`, `nextRefreshToken`, `IssuedSession` | RefreshToken chains: start, rotate, revoke. |

## AccessToken

- A JWT signed with EdDSA. Claims: `sub` (user id), `iat`, `exp` = `iat` + `accessTokenTtlSeconds`, `iss`, `aud: "xom"`; the header has `kid`. The token carries no role (`spec/05` §2).
- The audience is `ACCESS_TOKEN_AUDIENCE`. Other server-signed tokens (OAuth state, cursors) use other audiences, so they cannot be used as an AccessToken.
- Expired: `token_expired`. The client refreshes once and retries (`spec/05` §3). Every other failure is `unauthenticated`.
- A guest AccessToken is refused at or after `users.guest_expires_at`, even when its JWT has not expired yet.

## Google login

- `startGoogleLogin` returns the Google URL and a `nonce`. The HTTP layer stores the nonce in a short-lived cookie, which binds the signed `state` (valid 10 minutes) to this browser. `state` carries the nonce and the redirect path, which went through `safeRedirectPath`.
- `finishGoogleLogin` checks the signed `state` and that its nonce matches the cookie, exchanges `code`, then finds or creates the user.
- Wrong or tampered state, or a failed code exchange: `bad_request`. An unverified Google email: `forbidden`.

## Magic link

- `requestMagicLink` always reports success to the caller, so it does not reveal whether an account exists. A 429 would tell anyone that the address just asked for a link.
- It returns `false` and sends no mail when the address already has `magicLinksPerHour` links in the last hour, or when the latest link is younger than `magicLinkCooldownSeconds`.
- The count and the insert run under an advisory lock per address, so parallel requests cannot get past the limit.
- The token is random 256-bit. The database stores only its SHA-256 (`login_tokens`). Expiry is `magicLinkTtlSeconds`.
- `consumeMagicLink` is single use: one UPDATE sets `consumedAt` with the conditions "not used" and "not expired". Two simultaneous clicks: only one succeeds. A wrong, used or expired link: `gone`. Success finds or creates the user through the `email` identity.

## Upsert and race

- `upsertUser` links an identity to an existing account by verified email.
- Two first logins for the same email or handle can race. The loser retries and finds the winner's row.

## Refresh tokens

- `createSession` starts a chain: a random 256-bit token, its SHA-256 stored in `refresh_tokens` with a new `familyId`, `userAgent` cut to 300 characters, life `sessionTtlSeconds`.
- The next token of a chain is `HMAC-SHA256(REFRESH_TOKEN_SECRET, token)`, base64url (`spec/05` §2). Because it can be derived, the server can return the same next token during the grace period without storing it in clear.
- `refreshSession` (`POST /auth/refresh`):
  - a live, unrotated token: sets `rotated_at` and adds the next token to the same chain;
  - a rotated token reused within `refreshTokenGraceSeconds` (30 seconds) after `rotated_at`: returns the **same** next token. No new token is issued and the chain does not branch;
  - a rotated token reused after the grace period: treated as stolen, the whole family is revoked;
  - an unknown, revoked or expired token, or a deleted user: `unauthenticated`.
  - an expired guest User: `unauthenticated`; the refresh chain is revoked.
- The step runs in one transaction that locks the token row (`FOR UPDATE`). Two parallel calls with the same token queue up; the second sees `rotated_at` and gets the same next token.
- `revokeSession` revokes the whole family of the token. An unknown token is ignored, without error.
- `logout` revokes the family of the session cookie, if there is one.

## Redirect path

- `safeRedirectPath` resolves the input against the web origin the way a browser does, and accepts it only if it stays on that origin. The result is `pathname + search + hash`.
- It returns `null` for input over 200 characters, input with control characters or whitespace (also percent-encoded, e.g. `/%09/evil.com`), input on another origin, or input starting with `//`.
- The control-character regex carries a `biome-ignore` (`noControlCharactersInRegex`), because rejecting control characters is the point.

## Testing

- `test/auth/google.test.ts`: wrong nonce (state replayed from another browser) and tampered state.
- `test/auth/magic-link.test.ts`: the flow with the limits.
- `test/auth/refresh-tokens.test.ts`: rotation, the grace window, reuse outside the window (whole family revoked), access tokens with another audience. The expected next token is computed in the test with HMAC, independently of the code under test.
- `test/auth/redirect-path.test.ts`: pure function, no database.
