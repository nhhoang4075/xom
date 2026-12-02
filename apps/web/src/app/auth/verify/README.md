# auth/verify

Landing page of the magic link: `/auth/verify?token=...` (S2, spec/11).

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `VerifyPage`: shows a confirm button, then exchanges the token for a session. |

## Behaviour

- The token is never sent on page load. Mail scanners open links before the user does, and the token is single-use, so a scanner would burn it. The request `POST /auth/email/verify` runs only when the user clicks the button.
- On success a toast is shown and the user is moved on. The `redirectPath` is filtered again here (the API already filters it) because this is the point where the browser navigates.
- Login CSRF defence: the page shows whose account the user is about to enter and offers a way out.

## Testing

No dedicated test file in this folder.
