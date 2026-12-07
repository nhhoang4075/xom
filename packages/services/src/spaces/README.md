# Space use cases

Purpose: spaces (Xóm), their members, roles, invites, member settings and pinning. A space is created from a template and owned by one `owner`.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `spaces.ts` | `createSpace`, `getSpace`, `listMySpaces`, `getMemberSettings`, `updateMemberSettings`, `requireMember`, `getRole`, `findSpace`, `TEMPLATE_KEYS`, `toSpace` | Space lifecycle, the membership guard and member settings. |
| `members.ts` | `listMembers`, `updateMemberRole`, `removeMember`, `loadMember`, `toMember` | Member list, role changes, leaving and being removed. |
| `zones.ts` | `renameZone` | Renames a zone and publishes `zone.configured`. |
| `invites.ts` | `createInvite`, `listInvites`, `revokeInvite`, `previewInvite`, `acceptInvite` | Invite links and codes. |

## Membership guard

`requireMember` is the guard for every space operation:

- Space missing or soft-deleted: `not_found` (404).
- Caller is not a member of a **private** space: `not_found`. This hides that the space exists (`spec/05` §3).
- Caller is not a member of a public or unlisted space: `forbidden` (403).

## Spaces

- `TEMPLATE_KEYS` lists the templates (`spec/12` §8). The web app serves the map; the api only checks that the key is valid.
- `createSpace` writes the `spaces` row, the owner's `space_members` row and one `zones` row per `zone:<key>` of the template map, in one transaction. Default zone name comes from the template (`spec/06`).
  - Unknown template key: `validation_failed`.
  - Owner already has `maxOwnedSpaces` spaces: `quota_exceeded`.
- `toSpace` returns level and stars as temporary values (level 1, minimum rating) until the economy is wired in. `onlineCount` is always 0, because presence lives in the world.
- `listMySpaces` shows pinned spaces first, then newest by join date.
- `getSpace`: public and unlisted spaces are visible to anyone; a private one only to members, others get `not_found`.

## Member settings

- `getMemberSettings` and `updateMemberSettings` act on the caller's own row in one space: mute notifications, pin the space.
- `updateMemberSettings` is a partial update with optimistic concurrency: a `revision` that does not match gives `conflict` (409), with the current value in `details`.
- Pinning is limited to 5 spaces per user; the 6th gives `validation_failed` (400). Under concurrent pins the transaction locks every `space_members` row of the user (`FOR UPDATE OF spaceMembers`), so the limit cannot be passed by a race.
- The `settings` jsonb stores only values that differ from the default.

## Members

- `listMembers` lists members oldest first, with a cursor on `(joinedAt, userId)`. The cursor is signed with HMAC and does not expire. A bad cursor gives `validation_failed`; the caller must be a member. The timestamp travels as Postgres text: a JS Date would drop microseconds and repeat rows.
- `updateMemberRole` cannot set `owner`. It checks `member.set_role` for the caller's and the target's current and new roles. No permission: `forbidden`; no target: `not_found`.
- `removeMember` covers leaving (target is oneself) and removing someone else (needs `member.kick`). The owner cannot leave: `conflict`; ownership must be transferred first. Removal does not block re-entry; a ban is a `space_bans` row.
- `toMember` sets `lastSeenAt` to null, because presence lives in the world.

## Zones

- `renameZone` needs `zone.rename` (owner or admin). The membership and permission checks run before the zone is looked up; a zone of another space gives `not_found`.
- A name used by another zone of the space, ignoring case, gives `conflict`. The unique index `zones_space_name_key` enforces it, so concurrent renames cannot both succeed.
- `zone.configured` is published after the row is written. If publishing fails the request fails; sending the same name again publishes it again.

## Invites

- `createInvite` makes a random 9-byte code with a role, a use limit and an optional expiry. It needs `member.invite`. Inviting with role `admin` is a role change, so it also needs the `member.set_role` rule (owner only). No permission: `forbidden`.
- `listInvites` shows only live invites (not revoked, not expired, uses left) and needs `space.update`.
- `revokeInvite` sets `revokedAt`. It needs `space.update`; an invite of another space gives `not_found`.
- `previewInvite` shows the space name, member count and role for a code, with a `valid` flag. No membership needed. Unknown code or space: `not_found`.
- `acceptInvite` makes the user a member and increments `useCount`, in one transaction that locks the invite row (`FOR UPDATE`), so parallel accepts never exceed `maxUses`. An existing member gets their row back without using a slot. Errors: unknown code or space `not_found`; banned (`space_bans`) `forbidden`; revoked, expired or used up `gone`.

## Testing

- `test/spaces/spaces.test.ts`: settings, revision conflicts, role changes, kick and leave, invites (guest and admin limits), and the pin limit under concurrency (of two pins from four, exactly one succeeds). Pinned spaces come first in the list.
- `test/spaces/zones.test.ts`: rename permissions, hidden zones, taken names including concurrent renames, and the published event.
- `test/spaces/members-cursor.test.ts`: cursor paging. Two members joined at the same instant are ordered by user id; a feed cursor is refused by `listMembers`.
