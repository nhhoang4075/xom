# Space use cases

Purpose: spaces, their members, roles, invites, member settings and pinning. A space is created from a template and owned by one `owner`.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `spaces.ts` | `createSpace`, `getSpace`, `listMySpaces`, `getMemberSettings`, `updateMemberSettings`, `requireMember`, `getRole`, `findSpace`, `TEMPLATE_KEYS`, `toSpace`, `memberCounts` | Space lifecycle, the membership guard and member settings. |
| `templates.ts` | `listTemplates`, `maxMembersOf`, `TEMPLATE_KEYS` | The four public templates (`spec/12` §8) and each template's member limit. |
| `discovery.ts` | `listSpaces`, `joinSpace` | Discovering public spaces and joining one without an invite. |
| `zones.ts` | `listZones` | The zones of a space for its members. |
| `space-settings.ts` | `updateSpace` | `PATCH /spaces/:spaceId` (F-ADM-01, F-ADM-03). |
| `space-photo.ts` | `createSpacePhotoUpload` | Issues a signed WebP or JPEG photo upload ticket to an owner or admin. |
| `space-timezone.ts` | `spaceTimezoneState`, `spaceTimezoneColumns`, `effectiveSpaceTimezone`, `creatorTimezone` | Reading and writing the xóm time zone columns, and the creator's time zone. |
| `members.ts` | `listMembers`, `updateMemberRole`, `removeMember`, `loadMember`, `toMember` | Member list, role changes, leaving and being removed. |
| `zones.ts` | `renameZone` | Renames a zone and publishes `zone.configured`. |
| `member-left.ts` | `publishMemberLeft` (internal) | Publishes the `member.left` BusEvent after a removal or leave. |
| `invites.ts` | `createInvite`, `listInvites`, `revokeInvite`, `previewInvite`, `acceptInvite` | Invite links and codes. |
| `bans.ts` | `banMember`, `unbanMember` | Bans (F-ADM-05). |
| `reports.ts` | `listSpaceReports` | The report queue of a space. |
| `member-left.ts` | `publishMemberLeft` (internal) | Publishes the `member.left` BusEvent after a removal, leave or ban. |

## Membership guard

`requireMember` is the guard for every space operation:

- Space missing or soft-deleted: `not_found` (404).
- Caller is not a member of a **private** space: `not_found`. This hides that the space exists (`spec/05` §3).
- Caller is not a member of a public or unlisted space: `forbidden` (403).

## Spaces

- `TEMPLATE_KEYS` lists the templates (`spec/12` §8). The web app serves the map; the api only checks that the key is valid. `spaces.ts` re-exports it from `templates.ts`.
- `createSpace` writes the `spaces` row, the owner's `space_members` row and one `zones` row per `zone:<key>` of the template map, and one built-in `space_items` row per `templateBuiltinItems` entry (`builtin`, `template_object_key`, tile, `dir`, `zone_id` from the zone rows just inserted), in one transaction. Default zone name comes from the template (`spec/06`).
  - Unknown template key: `validation_failed`.
  - Owner already has `maxOwnedSpaces` spaces: `quota_exceeded`.
- `toSpace` returns `joinPolicy` from the row, and level and stars as temporary values (level 1, minimum rating) until the economy is wired in. `onlineCount` is always 0, because presence lives in the world. A caller that already counted the members passes the count, so a page of spaces is not one query per space.
- `memberCounts` counts the members of many spaces in one `GROUP BY` query; a space with no members is missing from the result. `listMySpaces` and `listSpaces` use it.
- `listMySpaces` shows pinned spaces first, then newest by join date.
- `getSpace`: public and unlisted spaces are visible to anyone; a private one only to members, others get `not_found`.
- `toSpace` returns `joinPolicy` and the effective `timezone`: a pending time zone whose `timezone_effective_at` has passed is already the effective one when read (`settleSpaceTimezone`), even before a write stores it. A xóm with no time zone (a row inserted without one) has no `timezone` in the DTO.
- `createSpace` stores the creator's effective time zone (`user_settings.settings.timeZone`). It is read with `matchTimeZone`, as `UserSettings` reads it: letter case is ignored and an alias becomes its canonical name (`asia/saigon` gives `Asia/Ho_Chi_Minh`); an unknown or missing value gives `Asia/Ho_Chi_Minh`, the default of `UserSettings.timeZone`. Migration `0017_backfill_space_timezone` applies the same rule once to every existing xóm, from its owner.

## Editing a xóm (`updateSpace`)

- One transaction locks the `spaces` row (`FOR UPDATE`), so two changes at once cannot both pass the once-a-day limit. Missing or deleted xóm: `not_found`; an outsider of a private xóm: `not_found`; another outsider, `member` or `guest`: `forbidden` (`space.update`, owner and admin).
- `name`, `description`, `visibility`: owner and admin.
- `slug`: needs xóm level 3 (spec/05 §8). The xóm level stays 1 until GAM-01 (not in v1), so any new slug gives 403 `level_required`; sending the current slug changes nothing.
- `joinPolicy`: only for `public` and `unlisted` (spec/02 §2.3); with `private` (stored or sent in the same request) it gives `validation_failed`. `approval` gives `validation_failed` too: TODO(spec/02 §2.3) the approval flow (#124) is not in v1.
- `timezone`: owner only (`forbidden` for admin). The rule is `requestSpaceTimezone` in `packages/core`: at most once per day of the effective time zone, over the limit 409 `quota_exceeded`; the new value is stored in `pending_timezone` with `timezone_effective_at` = the next 00:00 of the old time zone, and `timezone_changed_at` = now. The response shows the time zone still in effect. A xóm with no time zone takes the requested one at once.
- `photoKey`: `null` removes the photo; otherwise it must be `spaces/{spaceId}/photo/{uuidv7}.webp` or `.jpg` for this space, exist in the object store, be at most 2 MB and have the matching `image/webp` or `image/jpeg` content type, else `validation_failed`. After the commit the old object is deleted; a failed delete is only logged.
- `createSpacePhotoUpload` issues a five-minute ticket to an owner or admin, using the shared `PhotoUploadRequest` schema and 2 MB photo limit. The key extension matches the MIME type.
- A pending time zone is settled when read (`effectiveSpaceTimezone`, the one function every reader uses): once `timezone_effective_at` has passed, `Space.timezone` is the new one. The next write of the row (any field) also saves the settled columns. There is no worker job for it.
- A request that changes nothing returns the xóm without writing.

## Templates

- `listTemplates` returns the four templates with name, description, `maxMembers` and `previewKey` (`templates/<key>.webp`). The preview images are temporary files served by the web app (project owner decision 23/10/2026).
- `maxMembersOf(templateKey)` is the one source of a template's member limit, used by `listTemplates` and `joinSpace`. Today all four templates have `TEMPLATE_MAX_MEMBERS` (50). The limit counts every member of every role, whatever way they joined (`spec/02` §2.3, decision in #124); it is not the world's concurrent limit.

## Discovery and join

- `listSpaces` lists public spaces, newest first, with a signed cursor on `(created_at, id)` of kind `spaces`. The timestamp travels as Postgres text so microseconds survive. `q` matches the name with `ILIKE`; `%`, `_` and `\` in `q` are escaped. An exact `slug` also finds an unlisted space, never a private one (`spec/05` §8). The viewer's roles and the member counts of a page are read with one query each.
- `joinSpace` lets a user join a public or unlisted space without an invite and answers `Member`/201 (`spec/02` §2.3). In one transaction it locks the `spaces` row (`FOR UPDATE`), then checks in this order: private or missing `not_found`; banned (`space_bans`) `forbidden`; then, only for someone not yet a member: `joinPolicy = approval` `forbidden` (403, the requester uses `createJoinRequest`, `spec/05` members table), and the space already has `maxMembersOf(templateKey)` members `quota_exceeded` (409); then the insert. An existing member gets their row back, with the same role and `joinedAt`, and is not counted again, also when the space is full or needs approval. The lock means concurrent joins cannot overfill the space.

## Zones

- `listZones` needs membership (`requireMember`, so a private space hides itself with `not_found`). Every zone is returned with `privacy: "open"` and `accessCount: 0`, also rows saved as `private` before: private zones are deferred (`spec/02` §2.2, project owner decision 23/10/2026).

## Member settings

- `getMemberSettings` and `updateMemberSettings` act on the caller's own row in one space: mute notifications, pin the space.
- `updateMemberSettings` is a partial update with optimistic concurrency: a `revision` that does not match gives `conflict` (409), with the current value in `details`.
- Pinning is limited to 5 spaces per user; the 6th gives `validation_failed` (400). Under concurrent pins the transaction locks every `space_members` row of the user (`FOR UPDATE OF spaceMembers`), so the limit cannot be passed by a race.
- The `settings` jsonb stores only values that differ from the default.

## Members

- `listMembers` lists members oldest first, with a cursor on `(joinedAt, userId)`. The cursor is signed with HMAC and does not expire. A bad cursor gives `validation_failed`; the caller must be a member. The timestamp travels as Postgres text: a JS Date would drop microseconds and repeat rows.
- `updateMemberRole` cannot set `owner`. It checks `member.set_role` for the caller's and the target's current and new roles. No permission: `forbidden`; no target: `not_found`.
- `removeMember` covers leaving (target is oneself) and removing someone else (needs `member.kick`). The owner cannot leave: `conflict`; ownership must be transferred first. Removal does not block re-entry; a ban is a `space_bans` row.
- When `removeMember` really deleted a row it publishes `member.left` with reason `left` (oneself) or `removed`, so the world and the collab server close that person's connections within 2 s (spec/01 §4.11 F-ADM-05). A refused removal publishes nothing, and a bus failure is logged without failing the request: the world's periodic membership re-check is the safety net.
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
- `acceptInvite` makes the user a member and increments `useCount`, in one transaction that locks the invite row (`FOR UPDATE`), so parallel accepts never exceed `maxUses`. It also locks the `spaces` row, the same lock as `banMember` and `joinSpace`, so no accept can slip in between a ban check and the membership write. The ban is checked before the existing membership: a banned user is refused even if a stale `space_members` row is still there. An existing member gets their row back without using a slot. Errors: unknown code or space `not_found`; banned (`space_bans`) `forbidden`; revoked, expired or used up `gone`.

## Bans

- `banMember` and `unbanMember` lock the `spaces` row first, then the current role rows, so a ban never uses a role that changed at the same time. Only `owner` and `admin` manage bans; an outsider of a private space gets `not_found`, of another space `forbidden`.
- `banMember` locks the actor's and the target's member rows in user id order. The target must have a lower role (`member.ban` in spec/02 §2); nobody bans the owner or themself. In one transaction it inserts the `space_bans` row, deletes the membership and the target's `zone_access` rows in that space. A user who is neither a member nor banned gives `not_found`. Banning again keeps the first `bannedBy` and reason.
- After the commit `banMember` publishes `member.left` with reason `banned`. `publishMemberLeft` never fails the request: when the bus throws it logs the error and the ban still answers 204. The world's periodic membership re-check (`MEMBERSHIP_RECHECK_MS`) is the safety net.
- `unbanMember` locks only the actor's member row. It is idempotent and does not add the user back as a member (spec/05 §8).

## Reports

- `listSpaceReports` is for `owner` and `admin` of the space only (`forbidden` otherwise), newest first, with an optional `state` filter and a signed cursor of kind `reports` on `(created_at, id)`. The timestamp travels as Postgres text so microseconds survive (spec/05 §4, §8).

## Testing

- `test/spaces/spaces.test.ts`: settings, revision conflicts, role changes, kick and leave, invites (guest and admin limits), and the pin limit under concurrency (of two pins from four, exactly one succeeds). Pinned spaces come first in the list.
- `test/spaces/zones.test.ts`: rename permissions, hidden zones, taken names including concurrent renames, and the published event.
- `test/spaces/bans.test.ts`, `test/spaces/reports.test.ts`, `test/spaces/member-left.test.ts`: bans, the report queue, `member.left` from `removeMember`.
- `test/spaces/members-cursor.test.ts`: cursor paging. Two members joined at the same instant are ordered by user id; a feed cursor is refused by `listMembers`.
- `test/spaces/discovery.test.ts` and `test/spaces/templates.test.ts`: discovery, join and the member limit, open zones, the template list.
