# invite/[code]

Invite page `/invite/<code>` (S8, spec/11). Sign-in is required.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `InvitePage`: previews the invite, then accepts it and opens the space. |

## Flow

1. `GET /invites/:code` shows the space name, member count and whether the invite is still valid.
2. The accept button calls `POST /invites/:code/accept`.
3. On success the page navigates to `/s/<spaceId>/prejoin`, through `/onboarding?next=…` when the user has no character yet.

## Testing

`apps/web/test/onboarding-flow.test.tsx` covers where accepting leads.
