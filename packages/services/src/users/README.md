# User use cases

Purpose: the account profile (`Me`, public summary and public profile), profile photos, and the account settings with their timezone and notification rules.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `profile.ts` | `getMe`, `updateMe`, `getProfile`, `getUserById`, `getUserByHandle`, `createPhotoUpload`, `toMe`, `toUserSummary`, `isOwnPhotoKey`, `PHOTO_MAX_BYTES`, `PHOTO_UPLOAD_TTL_SECONDS`, `UserRow` | Profile reads and writes, and profile photos. |
| `settings.ts` | `getUserSettings`, `updateUserSettings`, `mergeUserSettingsWithDefaults`, `isValidTimeZone`, `DEFAULT_USER_SETTINGS` | Account settings, merged with the defaults in code. |

## Profile

- `getMe` returns the caller's profile. A missing account gives `not_found`.
- `toMe`: a look with missing layers gets the defaults. `needsOnboarding` is true while the user has not saved any look.
- `toUserSummary` is the public summary (`userId`, `handle`, `displayName`, `photoKey`). It never includes the email.
- `getUserById` and `getUserByHandle` return `null` for an unknown or deleted account (`deletedAt`).
- `getProfile` returns the public profile by handle, with follower and following counts. `followedByMe` is null for an anonymous viewer. Unknown or deleted: `not_found`. It never returns the email.
- `updateMe` changes `handle`, `displayName`, `bio` and `photoKey`. With no field given it returns the current profile.
  - `photoKey` must be null or sit under the caller's own prefix, otherwise `validation_failed`.
  - When `photoKey` changes, the object is checked with `head`: it must exist, be at most 2 MB, and its type must match the key's extension.
  - The old object is deleted after the database write. `photoKey: null` removes the photo and deletes the old object.
  - A taken handle gives `handle_taken`; a badly formed handle gives `validation_failed`.
  - The database rule `users_handle_format` allows only `[a-z0-9_]`. The protocol `Handle` also allows `.`, so a handle with a dot passes protocol validation and fails in the database.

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
- `test/users/settings.test.ts`: every notification kind follows the matrix in `spec/02` §6.4.
