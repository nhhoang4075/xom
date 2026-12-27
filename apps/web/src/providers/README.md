# providers

React context providers mounted once in the root layout (`app/layout.tsx`); `LeaveGuardProvider` is mounted by the space page.

## Files

| File | Responsibility |
| --- | --- |
| `query.tsx` | `QueryProvider`: one TanStack Query client per mount, for REST data. |
| `auth.tsx` | `AuthProvider`, `useAuth` and `useRequireMe`: sign-in state. On load it calls `POST /auth/refresh`. `useRequireMe` sends a guest to `/login?next=...`. |
| `display-settings-sync.tsx` | `DisplaySettingsSync`: loads the account display settings on every signed-in page and applies them; reloads them when another tab saves the account settings. |
| `media-context.ts`, `media-provider.tsx`, `use-media.ts` | `MediaProvider` takes the `MediaSession` of the space page, runs its 250 ms tick and the `M` and `C` keys (only when `canUseKeys()` says the map has focus), passes pointer, key, wheel and touch events and the page becoming visible to `recordActivity()` (so an idle media room reconnects on return), and gives `useMedia()` the snapshot, the mic/camera toggles, `startScreenShare`/`stopScreenShare` and `setVisibleVideoUsers`. The contract is in `lib/media/README.md`. |
| `leave-guard.tsx` | `LeaveGuardProvider`, `useLeaveGuard`: the space page asks before navigating away while a focus session runs (menu items, links, the back button where the browser allows cancelling it, and closing or reloading the tab). |
| `toast-store.ts` | Pure toast queue, not tied to React. Maximum 3 toasts; errors stay until dismissed, info and success hide after 5 seconds; identical toasts merge and reset the timer (spec/10-ui.md section 6.1). |
| `toast.tsx` | `ToastProvider`, `useToast`: renders the stacked toasts from `toast-store.ts`. |

## Testing

`apps/web/test/toast.test.ts` covers the queue. `apps/web/test/map-display-settings.test.tsx` covers the reload in `DisplaySettingsSync`. Other providers have no dedicated tests.
