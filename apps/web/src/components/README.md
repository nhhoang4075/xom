# components

Shared UI components of the web app that are not tied to one route.

## Files

| File | Responsibility |
| --- | --- |
| `avatar.tsx` | `Avatar`: round profile picture in sizes 20, 24, 32, 40, 64 and 96 px (spec/10-ui.md section 3). |

## Notes

- With no photo or when the image fails to load, the avatar shows the first letter on one of 8 fixed pale colours. `pickColorIndex` picks the colour from the user id or name, so the same person always gets the same colour.

## Testing

No tests in this folder.
