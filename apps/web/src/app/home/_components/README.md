# home/_components

## Files

| File | Responsibility |
| --- | --- |
| `space-list.tsx` | `SpaceList`: "Xóm của tôi" from `GET /me/spaces`, pinned first, with loading, empty and error states. The number is the member count. |
| `invite-entry.tsx` | `InviteEntry`: "Tham gia xóm" row of the side list; a dialog takes the code or link and opens `/invite/<code>`. |
| `feed.tsx` | `Feed`: the post list from `GET /feed` with cursor paging, the "Có n bài mới" bar (polls the first page every 3 s), loading, empty, error and end states. |
| `post-composer.tsx` | `PostComposer`: a one-line entry that opens the "Tạo bài đăng" dialog: personal page or a xóm, text and up to four photos; the draft stays when the dialog closes. |
| `post-card.tsx` | `PostCard`: one post with reactions, comments toggle, and edit/delete for its author. |
| `reaction-icon.tsx` | `ReactionIcon`: the in-xóm emote image for a reaction emoji, the emoji itself for any other. |
| `post-comments.tsx` | `PostComments`: paged comments of a post; a new comment shows at once and can be resent. |
| `side-panels.tsx` | `SidePanels`: empty "online" and "upcoming events" panels, a compact row above the feed below 1024 px. |
| `*.module.css` | Styles of the component with the same name. |

## Testing

No dedicated test file. `inviteCodeFrom` is covered in `apps/web/test/`.
