# onboarding

Route `/onboarding` (S3 "Getting started", spec/11). Sign-in is required.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `OnboardingPage`: requires a signed-in user. |
| `_components/` | The three steps and the progress bar. |

## Flow

- `/home` and an accepted invite open this page while `needsOnboarding` is true, that is while `users.look` is `{}`.
- `?next=` is the page to open at the end, checked by `safeNext`. An invite passes the device check of its xóm. Without it the flow ends on `/home`.
- "Để sau" shows only with `?next=` and saves nothing, so the user keeps the default look and is reminded after 10 minutes in the xóm.
- A user who already has a character is sent on at once.

## Testing

`apps/web/test/onboarding-flow.test.tsx` and `apps/web/test/onboarding.test.ts`.
