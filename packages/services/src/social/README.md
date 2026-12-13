# Social use cases

Purpose: the feed (posts from people and spaces you follow, plus posts in your spaces) and follows.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `feed.ts` | `feedPage`, `readablePostCondition` | Feed page and the SQL predicate that decides who may read a post. |
| `follows.ts` | `areFriends`, `follow`, `unfollow`, `listFollowers`, `listFollowing` | Mutual Follow lookup, follow and unfollow, and the follower and following lists. |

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

## Testing

- `test/social/feed.test.ts`: the read matrix of the predicate, with the core rule as the reference.
- `test/social/follows.test.ts`: the cases above, mutual-Follow friend lookup, paging, and a tampered cursor.
