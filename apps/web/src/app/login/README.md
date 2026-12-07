# login

Sign-in page `/login` (S2, spec/11).

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `LoginPage`: Google sign-in and email magic link. |
| `page.module.css` | Styles of the form and the divider. |

## Behaviour

- Google: navigates to `/auth/google/start`.
- Email: `POST /auth/email/start` sends a magic link. The send button stays disabled for `RESEND_SECONDS` and shows the countdown.
- A signed-in user is sent to `?next=`, which has already passed `safeNext` (see `lib/paths.ts`).
- `?error=` is set by the Google callback when sign-in failed; the page shows it.

## Testing

No dedicated test file in this folder.
