# Space tests

Purpose: suites for `src/spaces/`. The rules are in `src/spaces/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `spaces.test.ts` | Postgres, suffix `spaces` | Space creation with one zone row per template zone, invites (guest and admin limits), role changes, kick and leave, listing and paging, member settings with revisions, the pin limit under concurrency. |
| `members-cursor.test.ts` | Postgres, suffix `members_cursor` | `listMembers` paging with signed cursors: members who joined at the same instant are ordered by user id; the cursor has no expiry; a feed cursor is refused by `listMembers` and a member cursor by `feedPage`. |

## Testing

`bun test packages/services/test/spaces`, or `bun run check`.
