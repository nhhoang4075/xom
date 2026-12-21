# Space tests

Purpose: suites for `src/spaces/`. The rules are in `src/spaces/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `space-settings.test.ts` | Postgres, suffix `space_settings` | `updateSpace`: who may edit, hidden and deleted spaces, `slug` needs level 3, `joinPolicy` rules, WebP/JPEG photo key ownership, upload, size and matching type checks; `createSpacePhotoUpload`: shared request schema, owner/admin tickets and member rejection; time zone of a new space from the creator's settings; owner-only time zone change, once a day, effective at the next 00:00 of the old time zone; a matured pending time zone read as effective and saved by the next write of any field (not by an empty one); three concurrent changes, exactly one passes. |
| `spaces.test.ts` | Postgres, suffix `spaces` | Space creation with one zone row per template zone, invites (guest and admin limits), role changes, kick and leave, listing and paging, member settings with revisions, the pin limit under concurrency. |
| `member-left.test.ts` | Postgres, suffix `member_left` | `removeMember` publishes `member.left` (reason `removed` for a kick, `left` for leaving) only after the row is gone; a refused removal publishes nothing; a bus failure is logged and the removal still succeeds. |
| `discovery.test.ts` | Postgres, suffix `discovery` | Discovery and slug lookup, member counts per page, `joinPolicy` on each listed xóm, signed cursor with tied timestamps and with two spaces 1 µs apart, join: limit 50 over every role with concurrent joins, `approval` spaces refused with 403 for newcomers (public and unlisted) while existing members get their `Member` back and `open` still joins, repeated joins keep `joinedAt` also when full, bans, unlisted and private spaces, open zones for every role and for old `private` rows. |
| `templates.test.ts` | none | The four templates against `spec/12` §8 and `spec/02` §2.3, and `maxMembersOf` (50 for each). |
| `bans.test.ts` | Postgres, suffix `bans` | `member.left` is published only after the commit (read on another connection) and a bus failure is logged without failing the ban; the role matrix (expected values written from spec/02 §2, not from `can`); ban removes membership, blocks invites and old connection tokens, and a repeated ban keeps the first `bannedBy` and reason; hidden spaces; rollback when the removal fails; `acceptInvite` checks the ban before an existing membership; `acceptInvite` waits for the `spaces` lock and then sees the ban committed under it. |
| `reports.test.ts` | Postgres, suffix `reports` | Who may read the queue, the state filter, the cursor with two reports 1 µs apart, a tampered cursor and a cursor of another list. |
| `members-cursor.test.ts` | Postgres, suffix `members_cursor` | `listMembers` paging with signed cursors: members who joined at the same instant are ordered by user id; the cursor has no expiry; a feed cursor is refused by `listMembers` and a member cursor by `feedPage`. |

## Testing

`bun test packages/services/test/spaces`, or `bun run check`.
