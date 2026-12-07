# app/_components

Parts of the home page `/`.

## Files

| File | Responsibility |
| --- | --- |
| `my-spaces.tsx` | `MySpaces`: "Xóm của tôi" from `GET /me/spaces`, pinned first, with skeleton, empty and error-with-retry states. |
| `invite-entry.tsx` | `InviteEntry`: invite code or link input that opens `/invite/<code>`. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

No dedicated test file. `inviteCodeFrom` is covered in `apps/web/test/`.
