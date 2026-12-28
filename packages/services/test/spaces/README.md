# Space tests

Purpose: suites for `src/spaces/`. The rules are in `src/spaces/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `space-settings.test.ts` | Postgres, suffix `space_settings` | `updateSpace`: who may edit, hidden and deleted spaces, `slug` needs level 3, `joinPolicy` rules, WebP/JPEG photo key ownership, upload, size and matching type checks; `createSpacePhotoUpload`: shared request schema, owner/admin tickets and member rejection; time zone of a new space from the creator's settings; owner-only time zone change, once a day, effective at the next 00:00 of the old time zone; a matured pending time zone read as effective and saved by the next write of any field (not by an empty one); three concurrent changes, exactly one passes. |
| `spaces.test.ts` | Postgres, suffix `spaces` | Space creation with one zone row per template zone, invites (guest and admin limits), role changes, kick and leave, listing and paging, member settings with revisions, the pin limit under concurrency. |
| `member-left.test.ts` | Postgres, suffix `member_left` | `removeMember` publishes `member.left` (reason `removed` for a kick, `left` for leaving) only after the row is gone; a refused removal publishes nothing; a bus failure is logged and the removal still succeeds. |
| `discovery.test.ts` | Postgres, suffix `discovery` | Discovery and slug lookup, member counts per page, `joinPolicy` on each listed xóm, signed cursor with tied timestamps and with two spaces 1 µs apart, join: limit 50 over every role with concurrent joins, `approval` spaces refused with 403 for newcomers (public and unlisted) while existing members get their `Member` back and `open` still joins, repeated joins keep `joinedAt` also when full, bans, unlisted and private spaces, open zones for every role and for old `private` rows. |
| `join-requests.test.ts` | Postgres, suffix `join_requests` | Who may ask by visibility, policy, role and ban; repeat, 24-hour wait, cancel; list paging and permission; approve and reject with two approvers at once, a full xóm and a ban; requests ended by an invite, a self-join and a change to private, on invites the member limit; events published once. |
| `bans.test.ts` | Postgres, suffix `bans` | Role matrix, events after the commit, rollback, a person who is not a member with a pending request, the list and its cursor, unban, and joining or accepting an invite while a ban is being written. |
| `reports.test.ts` | Postgres, suffix `reports` | Who may report which content, repeats, the system queue, hiding a file and showing it again, removing content, two people deciding at once, decisions, permissions and the cursor. |
| `templates.test.ts` | none | The four templates against `spec/12` §8 and `spec/02` §2.3, and `maxMembersOf` (50 for each). |
| `members-cursor.test.ts` | Postgres, suffix `members_cursor` | `listMembers` paging with signed cursors: members who joined at the same instant are ordered by user id; the cursor has no expiry; a feed cursor is refused by `listMembers` and a member cursor by `feedPage`. |

## Testing

`bun test packages/services/test/spaces`, or `bun run check`.
