# User use cases

Purpose: the account profile (`Me`, public summary and public profile), profile photos, and the account settings with their timezone and notification rules.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `look.ts` | `lookOf`, `loadUserLook`, `checkUserLook` | The stored look as a valid `Look`, and the check of a look against the user's owned items. |
| `look-update.ts` | `updateMyLook` | Saves the user's look and publishes `look.changed`. |
| `my-items.ts` | `listMyItems`, `listUserItems` | Owned wearables, newest first on `(created_at, id)`, retired styles included. Only `GET /me/items` (F-ECO-07) includes ownership IDs and acquisition times. |
| `user-spaces.ts` | `listUserSpaces` | Cursor pagination over current memberships for the public profile. |
| `profile.ts` | `getMe`, `updateMe`, `getProfile`, `getUserById`, `getUserByHandle`, `requireProfileUser`, `createPhotoUpload`, `toMe`, `toUserSummary`, `isOwnPhotoKey`, `PHOTO_MAX_BYTES`, `PHOTO_UPLOAD_TTL_SECONDS`, `UserRow` | Profile reads and writes, and profile photos. |
| `focus-board.ts` | `getMyFocusStats`, `listMyFocusSessions` | The caller's focus minutes per day and this week, and their session history (F-FOC-05). Reads `focus_sessions` only. |
| `focus-session-work.ts` | `focusSessionWork` | Splits one stored session into counted minutes per local day. Shared by the board and the focus reward. |
| `settings.ts` | `getUserSettings`, `updateUserSettings`, `mergeUserSettingsWithDefaults`, `isValidTimeZone`, `DEFAULT_USER_SETTINGS` | Account settings, merged with the defaults in code. A stored `timeZone` is read with `matchTimeZone` (letter case ignored, alias to canonical name, otherwise `Asia/Ho_Chi_Minh`); `isValidTimeZone` only accepts canonical names from `TIMEZONES`. |
| `reward-time-zone.ts` | `effectiveRewardTimeZone`, `scheduleRewardTimeZone` | Keeps the effective time zone history in the existing settings JSON for rewards. Changes take effect at the previous zone's next midnight. Reward decisions use the recipient's zone at the activity timestamp. The settings form reads the chosen value. |

## Profile

- `listUserSpaces` and `listUserItems` are public. Both use `requireProfileUser` to return `not_found` for accounts that are unknown, deleted or pending deletion.
- `listUserSpaces` returns `spaceId`, `name` and `photoKey` for `public` spaces the user belongs to, excluding deleted spaces and banned memberships. The newest memberships come first, with descending space ID breaking ties. Even the profile owner cannot see `unlisted` or `private` spaces through this list.
- `listUserItems` returns only the `itemKey` of each owned wearable. There is no collection privacy setting.
- `getMe` returns the caller's profile. A missing account gives `not_found`.
- `toMe`: `lookOf` fills in the look (see Look). `needsOnboarding` is true while the user has not saved any look.
- `toUserSummary` is the public summary (`userId`, `handle`, `displayName`, `photoKey`). It never includes the email.
- `getUserById` and `getUserByHandle` return `null` for an unknown or deleted account (`deletedAt`).
- `getProfile` returns the public profile by handle, with `affiliation`, `skills`, the XP progress within `userLevel` and the XP required to reach the next level, plus the displayed streak summary and follower/following counts. The streak uses the user's effective time zone and the worker-owned `streaks` row; this service only reads it. `followedByMe` is null for an anonymous viewer. `sharedSpaces` is empty for an anonymous viewer or the profile owner; otherwise it lists current shared spaces in the viewer's membership join order, excluding removed and banned memberships. `lastVisitedAt` is null because `space_members` has no visit timestamp. Unknown or deleted: `not_found`. It never returns the email.
- `updateMe` changes `handle`, `displayName`, `bio`, `photoKey`, `affiliation` and `skills`. With no field given it returns the current profile. Handle changes are serialized on the user row; after the first post-sign-up change, another change is refused until 30 days have elapsed, with `rate_limited`, `retryAt` and `retryAfterMs`.
  - `photoKey` must be null or sit under the caller's own prefix, otherwise `validation_failed`.
  - When `photoKey` changes, the object is checked with `head`: it must exist, be at most 2 MB, and its type must match the key's extension.
  - The old object is deleted after the database write. `photoKey: null` removes the photo and deletes the old object.
  - A taken handle gives `handle_taken`; a badly formed handle gives `validation_failed`.

## Look

- `lookOf(userId, stored)` turns the value of `users.look` into a valid `Look` (spec/13 §6). Each layer (`body`, `outfit`, `hair`) is read on its own: a missing or malformed layer takes the default of that layer, and then `checkLook` of `@xom/core` replaces any part whose item, layer or variant is not in the catalog. `{}` therefore gives the default look of the user.
- The default look is picked from the free items by a hash of `userId` (`defaultLook` in `@xom/core`), so the same user always gets the same look and a crowd does not look identical.
- `checkUserLook(deps, userId, look)` loads the user's `user_items` and runs `checkLook` with them: a part is replaced by the default of its layer, and the reason is returned in `issues` (`unknown_item`, `not_wearable`, `wrong_layer`, `unknown_variant`, `not_owned`). `not_owned` only applies to items with a price above 0; no item has one yet.
- `updateMyLook` (`PUT /me/look`) runs `checkUserLook` first. Any issue rejects the request and nothing is written or published: `forbidden` when every issue is `not_owned`, otherwise `validation_failed`; both carry `details.issues` (`path` is `look.<layer>`, `message` is the reason).
- `look.changed` (`spaceId` null) is published after the row is written. If publishing fails the request fails; sending the same look again publishes it again.
- `privacy.changed` (`spaceId` null) is published after the row is written whenever the patch carries `privacy.showFocusing`, so World can update a live avatar; if publishing fails the request fails, and saving the value again publishes it again.
- `loadUserLook` returns the current look of an account, or `null` if it no longer exists; the world uses it when it receives `look.changed`.
- `getMe`, `getProfile` and `loadMemberProfile` (`../world/members.ts`) read the look through `lookOf`; the world never sends an invalid look.

## Focus board

- Both reads return only the caller's own sessions. There is no ranking and no way to read another person's time.
- A day is a day in the user's effective time zone at the time of each part of a session, the same split as the focus reward, so a session across midnight counts in both days.
- `getMyFocusStats` counts ended sessions only: the counted end of an open session is not known yet. `daily` ends today, oldest first, and includes days with 0 minutes. Seconds are added up within a day before rounding down to whole minutes; `weekMinutes` is the sum of those days since Monday.
- `listMyFocusSessions` is newest first with the signed cursor kind `focus_sessions`. An open session has `endedAt: null` and 0 minutes. `label` is always null because sessions store no label.

## Photos

- `createPhotoUpload` issues a ticket to upload the profile photo to storage (R2 or disk). The key is `users/{userId}/photo/{uuidv7}.webp` or `.jpg`. The ticket lasts `PHOTO_UPLOAD_TTL_SECONDS` = 300 seconds and the size limit is `PHOTO_MAX_BYTES` = 2 MB (`spec/05`, `spec/06` §6).
- `isOwnPhotoKey` is true only for a key under the caller's own prefix, which blocks IDOR: nobody can attach another user's photo as `photoKey` (`spec/06` §R2).
- Other extensions, for example png or gif, are refused.

## Settings

- `DEFAULT_USER_SETTINGS` holds the defaults used when nothing is saved. `mergeUserSettingsWithDefaults` merges the saved values with them; `getUserSettings` returns the full merged object.
- `updateUserSettings` is a deep merge. A `revision` that does not match the current one gives `conflict` (409), with the current settings in `details`.
- `isValidTimeZone` accepts IANA names and their aliases, for example `Asia/Ho_Chi_Minh`.

## Testing

- `test/users/profile.test.ts`: profile reads and writes, photo key rules (other extensions refused, another user's key refused).
- `test/users/look.test.ts`: the default look of `{}`, a stored valid look, a wrong part replaced by its layer default, the ownership check, and `updateMyLook` (saved and published, or rejected with nothing written).
- `test/users/settings.test.ts`: every notification kind follows the matrix in `spec/02` §6.4.
