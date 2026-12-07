# spaces/new

Create a xóm, `/spaces/new` (S7, spec/11). Sign-in is required.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `NewSpacePage`: holds the current step, the picked template and the created space. |
| `page.module.css` | Page layout. |

## Flow

1. Pick a space template.
2. Name, description and visibility; `POST /spaces`. The page waits for the server (spec/10 section 6.3).
3. Create and copy an invite link (`POST /spaces/:spaceId/invites`), or skip. Then open `/s/<spaceId>` with a toast.

## Testing

No dedicated test file.
