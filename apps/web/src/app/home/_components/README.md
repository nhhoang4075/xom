# home/_components

## Files

| File | Responsibility |
| --- | --- |
| `space-list.tsx` | `SpaceList`: "Xóm của tôi" from `GET /me/spaces`, pinned first, with loading, empty and error states. The number is the member count. |
| `friends-entry.tsx` | `FriendsEntry`: "Bạn bè" row of the side list; opens the friends list of the signed-in user in the shared `FollowListDialog` (F-SOC-02). |
| `invite-entry.tsx` | `InviteEntry`: "Tham gia xóm" row of the side list; a dialog takes the code or link and opens `/invite/<code>`. |
| `feed.tsx` | `Feed`: the post list from `GET /feed` with cursor paging, the "Có n bài mới" bar (polls the first page every 3 s), loading, empty, error and end states. |
| `start-cards.tsx` | `StartCards`: "Tạo xóm đầu tiên" and "Khám phá xóm", above the feed while the user has no xóm (S3). |
| `post-composer.tsx` | `PostComposer`: a one-line entry that opens the "Tạo bài đăng" dialog: personal page or a xóm, text and up to four photos (chosen with the button or pasted into the text box); the draft stays when the dialog closes. |
| `post-card.tsx` | `PostCard`: one post with reactions, comments toggle, and edit/delete for its author. |
| `post-companions.tsx` | `PostCompanions`: "cùng với" and the people a recap names, three names first. |
| `recap-drafts.tsx` | `RecapDrafts`: the recap drafts waiting for the user, and the dialog that `?recap=` opens (S16). |
| `recap-dialog.tsx`, `recap-form.tsx` | `RecapDialog`: the draft to edit and post with its note, documents and board pictures, or the recap someone already posted. |
| `reaction-icon.tsx` | `ReactionIcon`: the in-xóm emote image for a reaction emoji, the emoji itself for any other. |
| `online-friends.tsx` | `OnlineFriends`: friends from `GET /me/friends/online` with "Đang ở <xóm>" when the name is not hidden; polls every 4 s while the tab is visible (F-SOC-02 asks for 5 s), with loading, empty and error states. |
| `side-panels.tsx` | `SidePanels`: the "Đang online" and "Sự kiện sắp tới" panels, a compact row above the feed below 1024 px. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

`apps/web/test/online-friends.test.tsx` covers the online list. `inviteCodeFrom` is covered in `apps/web/test/`.
