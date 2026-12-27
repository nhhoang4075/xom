# u/[handle]/_components

Follow controls on the public profile.

## Files

| File | Responsibility |
| --- | --- |
| `profile-header.tsx`, `profile-header.module.css` | `ProfileHeader`: photo, the whole character standing at the right of the card (top right on a narrow screen, level with the photo), name, handle, bio, affiliation, skills, level + XP bar, streak, follower counts and the follow / message actions. |
| `profile-message-action.tsx` | `ProfileMessageAction`: links signed-in viewers to the target profile's most recent shared xóm, or disables the action with a hint when none is shared. |
| `profile-tabs.tsx`, `profile-tabs.module.css` | `ProfileTabs`: Bài đăng, Xóm, Bộ sưu tập tabs, each "Sắp có" until the API exists. |
| `follow-button.tsx` | `FollowButton`: follow or following toggle, built on `useOptimisticPatch`. |
| `follow-list-dialog.tsx` | `FollowListDialog` and `FollowListItem`: paginated list of followers or following. |

## Behaviour

- Follow button: no success toast (spec/10-ui.md section 6.3). Hidden on the user's own profile. A guest who presses it goes to `/login?next=...`.
- Message action: hidden on the user's own profile. A signed-in viewer opens the conversation through the first `sharedSpaces` entry; no shared xóm leaves the action disabled with a hint. A signed-out viewer keeps the disabled action.
- Follow list: cursor pagination, Esc closes, focus stays inside while open and returns to the opening button on close (spec/10-ui.md section 7.2).

## Testing

No dedicated test file in this folder.
