# home/_components

## Files

| File | Responsibility |
| --- | --- |
| `space-list.tsx` | `SpaceList`: "Xóm của tôi" from `GET /me/spaces`, pinned first, with loading, empty and error states. The number is the member count. |
| `invite-entry.tsx` | `InviteEntry`: "Tham gia xóm" row of the side list; a dialog takes the code or link and opens `/invite/<code>`. |
| `feed.tsx` | `Feed`: disabled post composer and empty feed until posts exist. |
| `side-panels.tsx` | `SidePanels`: empty "online" and "upcoming events" panels. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

No dedicated test file. `inviteCodeFrom` is covered in `apps/web/test/`.
