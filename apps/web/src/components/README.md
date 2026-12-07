# components

Shared UI components of the web app that are not tied to one route.

## Files

| File | Responsibility |
| --- | --- |
| `avatar.tsx` | `Avatar`: turns a `photoKey` into a URL and draws it with `ProfilePhoto` from `@xom/ui` (spec/10-ui.md section 6.1, profile photo). |

## Testing

No tests in this folder. The fallback letter, colours and presence marks are tested in `packages/ui/test/profile-photo/`.
