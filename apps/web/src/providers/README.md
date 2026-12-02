# providers

React context providers mounted once in the root layout (`app/layout.tsx`).

## Files

| File | Responsibility |
| --- | --- |
| `query.tsx` | `QueryProvider`: one TanStack Query client per mount, for REST data. |
| `auth.tsx` | `AuthProvider`, `useAuth` and `useRequireMe`: sign-in state. On load it calls `POST /auth/refresh`. `useRequireMe` sends a guest to `/login?next=...`. |
| `display-settings-sync.tsx` | `DisplaySettingsSync`: loads the account display settings on every signed-in page and applies them. |
| `toast-store.ts` | Pure toast queue, not tied to React. Maximum 3 toasts; errors stay until dismissed, info and success hide after 5 seconds; identical toasts merge and reset the timer (spec/10-ui.md section 6.1). |
| `toast.tsx` | `ToastProvider`, `useToast`: renders the stacked toasts from `toast-store.ts`. |

## Testing

`apps/web/test/toast.test.ts` covers the queue. Other providers have no dedicated tests.
