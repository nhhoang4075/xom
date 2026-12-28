# Social use cases

Purpose: the feed, follows and comments on posts, meetups and files.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `feed.ts` | `feedPage`, `readablePostCondition` | Feed page and the SQL predicate that decides who may read a post. |
| `follows.ts` | `areFriends`, `follow`, `unfollow`, `listFollowers`, `listFollowing` | Mutual Follow lookup, follow and unfollow, and the follower and following lists. |
| `online-friends.ts` | `listOnlineFriends` | Mutual follows with a presence record, filtered by `privacy.presenceVisibleTo`. |
| `post-photos.ts` | `createPostPhotoUpload`, `parsePostPhotoKey`, `requireUploadedPostPhotos`, `requireReadablePostPhoto` | Upload tickets for post photos, the checks before a post takes a key, and who may read a photo. |
| `posts.ts` | `createPost`, `getPost`, `updatePost`, `deletePost`, `listFeed`, `listUserPosts`, `listSpacePosts` | Posts with authors, comment counts and reaction counts; audience and delete rules of `spec/02` §5.1. A post takes at most 4 photos. A recap goes to the xóm of its source, once per source. |
| `recap-sessions.ts` | `findRecapSession`, `requireRecapSession`, `listAttendedSources`, `listMeetupsEndedSince`, `recapSourceOfEvent` | The gathering, event occurrence or focus session behind a `RecapSource`: who was present, where and when (`spec/02` §4.12). |
| `recap-drafts.ts` | `getRecapDraft`, `listMyRecapDrafts`, `findRecapPost` | Builds a draft from the session, its note, boards and documents. Nothing is stored. |
| `recap-people.ts` | `recapPeople`, `participantsByPost`, `namedInPostCondition` | The people a recap may name, by `privacy.appearInRecaps`. |
| `reactions.ts` | `addReaction`, `removeReaction` | Idempotent reactions on posts and comments; whoever can read the target can react. |
| `reaction-summaries.ts` | `reactionsByTarget`, `emptyReactions` | Load per-emoji counts and distinct users for a page of readable posts or comments. Show the two most recent reactors, breaking ties by user ID. |
| `comments.ts` | `listComments`, `createComment`, `deleteComment` | Readable comments, creation events and soft deletion. |
| `search.ts` | `search` (F-SOC-07): people by display name or @handle and public xóm by name, newest first, one cursor over both. `private` and `unlisted` xóm never appear; posts are not searched yet. |

## Post photos

- A key is `users/{userId}/posts/{uuidv7}.webp` or `.jpg`, at most 2 MB. A post takes only the author's own uploaded keys, without repeats.
- The uploader always reads the photo. Anyone else reads it only through a post of the uploader that is not deleted, holds the key and is visible to them (`spec/05` §8).

## Recaps

- Presence comes from its owner: `gathering_members`, the visits of the reserved room with the rule of `meetup_attendance`, or the focus session itself. An event is read from the visits, so its draft does not wait for the attendance list.
- The people who allow it are saved in `post_participants` with the post. Lists filter by the current setting again, so turning it off hides older recaps too.
- Two people posting at once meet at `posts_recap_source_uniq`; the second gets `conflict` with the `postId` of the first.
- A board is offered only when its last save is not later than the end of the session, plus the longest save delay of `apps/collab`.

## Comments

- Comments use the existing `comments` table and REST contract. A meetup or file comment requires a current member; an invited guest can read comments on an event they can view.
- Lists are newest first with a signed cursor; the screen reverses each page for oldest-first display.
- Creating a comment publishes `comment.created` for the worker notification flow. Deleting a comment sets `deletedAt`.

## Feed

- `feedPage` returns the posts of the caller, of the people the caller follows, and of the spaces where the caller is a member or follows. Newest first, read through `readablePostCondition`.
- Pagination is keyset on `(created_at, id)` using the raw Postgres `timestamptz::text` string so microsecond precision is preserved. The cursor is signed with HMAC using `cursorSecret` (`spec/05` §4). A bad cursor gives `validation_failed`.
- `limit` is clamped to 1-50, default 20. The result is `posts` and `nextCursor` (null at the end).
- The database is the source of truth. A Redis cache `feed:{userId}` may cache only the first page.
- `readablePostCondition` is the SQL form of `canReadPost` in `@xom/core/rules` (`spec/02`, the table of who may read). It must filter in SQL, so the core function is not called per row. `test/social/feed.test.ts` checks that the two agree.
- Rules of the predicate:
  - the author always reads their own post;
  - a space post is `public` if the space is not private (evaluated at read time; a deleted space counts as closed), otherwise only members read it;
  - a personal post is `public`; `followers` if the viewer follows the author; `friends` if they follow each other.
  - The feed only reaches posts of people and spaces the viewer follows. Reading one post directly still allows `public` to everyone.

## Follows

- `follow` (`POST /follows`):
  - target kind `space` is not supported: `validation_failed` with "Chưa hỗ trợ.";
  - following oneself: `validation_failed` with "Không thể tự theo dõi chính mình.";
  - unknown or soft-deleted target user: `not_found`;
  - idempotent: `INSERT ... ON CONFLICT DO NOTHING`, so a repeat succeeds (204).
- `unfollow` (`DELETE /follows`): target kind `space` gives `validation_failed` "Chưa hỗ trợ."; a row is deleted if present; not following still succeeds (204).
- `listFollowers` (`GET /users/:userId/followers`) and `listFollowing` (`GET /users/:userId/following`) list newest first with a cursor. Soft-deleted users do not appear. `listFollowing` includes `handle` for target kind `user` (decision #84).

## Online friends

- `listOnlineFriends` (`GET /me/friends/online`) reads presence through `PresenceStore`; world is its only writer. It asks only about friends who already pass `canSeePresence`, in the xóms where they are current members.
- `online`, `away` and `busy` all count, because each of them has a world connection (`spec/02` §4.11). The state itself is not returned.
- One entry per friend. With connections in several xóms, the latest `connectedAt` gives the name.
- `spaceId` and `spaceName` are null when that xóm is `private` and the caller is not a member. Room, activity and companions are never returned (`spec/02` §5.1).

## Testing

- `test/social/online-friends.test.ts`: the audience of each setting, stored and default values, hidden names, several xóms and expiry.

- `test/social/recaps.test.ts`: drafts of the three kinds of session, who may see them, the one-post rule, profiles and `privacy.appearInRecaps`.
- `test/social/feed.test.ts`: the read matrix of the predicate, with the core rule as the reference.
- `test/social/follows.test.ts`: the cases above, mutual-Follow friend lookup, paging, and a tampered cursor.
- `test/social/comments.test.ts`: meetup comments, guest permissions, soft deletion, and private-event visibility.
