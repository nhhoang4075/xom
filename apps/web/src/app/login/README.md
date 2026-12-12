# login

Sign-in page `/login` (S2, spec/11).

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `LoginPage`: Google sign-in and email magic link. |
| `page.module.css` | Styles of the form and the divider. |

## Behaviour

- Google: navigates to `/auth/google/start`.
- Email: `POST /auth/email/start` sends a magic link. When `NEXT_PUBLIC_TURNSTILE_SITE_KEY` is set, an invisible Turnstile widget must provide a token before the send button is enabled; every attempt resets the widget and uses a new token. Widget failures show "Xác minh thất bại" with a retry action. When the key is empty, the local flow sends `dev`.
- Google sign-in does not depend on Turnstile.
- The send button stays disabled for `RESEND_SECONDS` after a link is sent and shows the countdown.
- A signed-in user is sent to `?next=`, which has already passed `safeNext` (see `lib/paths.ts`).
- `?error=` is set by the Google callback when sign-in failed; the page shows it.

## Testing

No dedicated test file in this folder.
