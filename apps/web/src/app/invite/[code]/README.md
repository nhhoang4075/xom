# invite/[code]

Invite page `/invite/<code>` (S8, spec/11). Sign-in is required.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `InvitePage`: previews the invite, then accepts it and opens the space. |

## Flow

1. `GET /invites/:code` shows the space name, member count, role and whether the invite is still valid.
2. The accept button calls `POST /invites/:code/accept`.
3. On success the page navigates to `/s/<spaceId>`.

`ROLE_LABEL` maps a role to the Vietnamese label shown to the user.

## Testing

No dedicated test file in this folder.
