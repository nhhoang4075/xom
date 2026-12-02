# Identity adapters

Purpose: sign-in with an external identity provider. Production uses Google OAuth 2.0; development and tests use a fake that signs in any email.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `google.ts` | `GoogleIdentityProvider` (options `GoogleOptions`): OAuth 2.0 authorization code flow with plain `fetch`. | `IdentityProvider` (`@xom/core/ports/identity`) |
| `fake.ts` | `FakeIdentityProvider`: development and test sign-in. | `IdentityProvider` |

## Google flow

- `authUrl(state)` builds the Google consent URL with scope `openid email profile` and `prompt=select_account`, so the user always picks an account. `state` is supplied by the caller, already signed, to prevent CSRF.
- `exchange(code)` posts the code to the token endpoint, reads `access_token`, then calls userinfo and returns `subject`, `email`, `emailVerified`, `name` and `pictureUrl`.
- It throws if Google rejects the token or userinfo call, if the token response has no `access_token`, or if the profile has no `sub` or `email`.
- `emailVerified` is `true` only when Google sends exactly `true`.

## Fake flow

- `authUrl(state)` skips Google and returns the callback URL with `code=dev@xom.local` and the given `state`.
- `exchange(code)` returns a preset profile from the `profiles` map if one exists. Otherwise the code must contain `@` and is used as the email, with `emailVerified: true`.
- Security: anyone can sign in as anyone. `createIdentityProvider` refuses this adapter unless `APP_ENV` is `dev` or `test`.

## Failure modes

- Google token or userinfo failures throw an `Error` that includes the HTTP status.

## Testing

`test/identity-contract.ts` runs for both providers: the auth URL contains the state, a valid code returns a profile, an invalid code is rejected. Google-specific tests (URL parameters, token then userinfo calls) and boot rules are in `test/adapters.test.ts`.
