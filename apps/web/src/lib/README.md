# lib

Plain TypeScript helpers of the web app (no React components). Subfolders group the REST client, the world socket and design-token helpers.

## Files

| File | Responsibility |
| --- | --- |
| `optimistic-patch.ts` | Pure part of the optimistic save: merges the server copy with pending changes, drops one change, and runs one save with 409 handling. |
| `paths.ts` | `safeNext` blocks open redirects after sign-in. `inviteCodeFrom` reads an invite code from a plain code or a pasted link. |
| `photo.ts` | `photoUrl` builds the public photo URL. `cropAndCompressAvatar` crops to a 512 x 512 square, strips EXIF and exports WebP (JPEG fallback). `uploadAvatar` asks for an upload ticket and sends the bytes. |
| `theme.ts` | Applies theme and reduced-motion settings to `<html>`, and reads and writes the `xom_theme` cookie. |

## Subfolders

| Folder | Content |
| --- | --- |
| `api/` | REST client, token store and endpoint wrappers. |
| `world/` | World socket client, model and input helpers. |
| `design/` | Token variable name helpers. |

## Notes

- `safeNext` runs five checks: input shape and length, same-origin parsing by the browser, origin check after parsing, and a second pathname check after normalisation. Example of an attack it blocks: `/login?next=//evil.com`.
- The theme cookie lasts one year so the server can set `data-theme` before the first paint.
- The avatar output is never PNG (spec/05 and spec/06).

## Testing

`apps/web/test/` covers these helpers, for example `photo.test.ts`, `optimistic-patch.test.ts` and `access-token.test.ts`.
