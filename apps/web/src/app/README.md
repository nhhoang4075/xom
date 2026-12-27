# app

Next.js App Router tree of the Xóm web app. Each folder with a `page.tsx` is a route; the root `layout.tsx` wraps every page.

## Files

| File | Responsibility |
| --- | --- |
| `icon.svg` | Favicon (copy of `design/logo/favicon.svg`), picked up by the App Router. |
| `layout.tsx` | Root layout: SEO metadata, loads Geist, Geist Mono and Source Serif 4 (`latin`, `vietnamese`) into the `--xom-font-*` tokens, sets `lang="vi"` on `<html>`, applies the saved theme from the `xom_theme` cookie before first paint, wraps the shared providers (query, auth, display settings, toast). |
| `page.tsx` | `/`: the landing page for signed-out visitors; signed-in users go to `/home`. |
| `not-found.tsx` | 404 screen (S20). |
| `error.tsx` | Error screen with retry (S20). |
| `globals.css` | Global styles: base reset, toast system and settings screen sections. |

## Routes

| Route | Folder |
| --- | --- |
| `/` | `page.tsx` |
| `/login` | `login/` |
| `/auth/verify` | `auth/verify/` |
| `/onboarding` | `onboarding/` |
| `/home` | `home/` |
| `/spaces` | `spaces/` |
| `/notifications` | `notifications/` |
| `/spaces/new` | `spaces/new/` |
| `/invite/[code]` | `invite/[code]/` |
| `/s/[spaceId]` | `s/[spaceId]/` |
| `/settings` | `settings/` |
| `/me/look` | `me/look/` |
| `/u/[handle]` | `u/[handle]/` |
| `/design` | `design/` (returns 404 in production) |
| `/health` | `health/route.ts` (deploy health check, `{"status":"ok"}`) |

## Notes

- Route pages hold UI state and call the REST client (`#src/lib/api/`) and the world socket (`#src/lib/world/`); shared logic lives in `lib/`, not in pages.
- End-user copy (titles, toasts, error text) stays in Vietnamese.

## Testing

Covered by `apps/web/test/` (unit tests of the helpers used by these pages). Pages have no direct tests in this folder.
