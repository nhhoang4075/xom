# Social tests

Purpose: suites for `src/social/`. The rules are in `src/social/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `comments.test.ts` | Postgres, suffix `social_comments` | Meetup comment permissions, private-event visibility, creation and soft deletion. |
| `feed.test.ts` | Postgres, suffix `social_feed` | `feedPage` and its SQL read predicate. A matrix of viewers (author, follower, friend, member, non-member) against post audiences (members, public, followers, friends), with the core rule as the reference. A private space shows nothing to non-members; a space that turns public leaks only the posts its authors made public. |
| `follows.test.ts` | Postgres, suffix `social_follows` | Follow and unfollow: space target refused, self-follow refused, unknown user `not_found`, idempotent follow and unfollow, cursor paging, soft-deleted users hidden, tampered cursor refused. |

## Testing

`bun test packages/services/test/social`, or `bun run check`.
