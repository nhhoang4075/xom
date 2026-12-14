# Media use cases

Purpose: sign the MediaToken (a LiveKit token for one user into one media room) after the rules say the user may join, and remove a user from a room. World and api share `signMediaGrant`; the REST fallback adds the permission checks.

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `media-grant.ts` | `signMediaGrant`, `createMediaToken`, `removeFromMediaRoom`, `MediaGrantInput`, `MediaRemovalInput` | Signing, removal and the REST use case behind `POST /spaces/:spaceId/media-tokens`. |
| `recordings.ts` | `listSpaceRecordings`, `getRecordingDownload`, `deleteRecording` | Members can read ready recordings during the 30-day window. Owner and admin can set only `deleted_at`. |
| `recording-key.ts` | `isRecordingKey` | Checks the space prefix and MP4 key before storage access. |
| `recording-cleanup.ts` | `purgeExpiredRecordings` | Locks each eligible row, deletes the object, then deletes the row (spec 06 §3). |
| `recording-ended.ts` | `publishRecordingEnded` | Matches a verified report to a recording and publishes the terminal event. World owns status changes. |

## Rules

- `signMediaGrant` needs only `clock` and `media`. It does no permission check: the caller (world on entering a zone, or `createMediaToken`) has already decided. It returns `{ mediaRoom, url, token, expiresAt, canPublish }`; the token lives `MEDIA_TOKEN_TTL_SECONDS` (600 s), identity is the user id, the participant name is the display name.
- `canPublish` comes from `canPublishInZone` (`@xom/core/rules`): `false` in a `quiet` zone, in a `stage` zone only for the person on the stage, `true` otherwise. A `space-*` room has no zone mode and always allows publishing.
- `removeFromMediaRoom` needs only `media`. The caller passes the time of the call (`atMs`); tokens issued up to and including that second are revoked (`mediaRevokeCutoffMs`). LiveKit rejects a cutoff more than 60 s from its own time, so an old time must not be passed.
- `createMediaToken` (REST fallback):
  - the caller must be a member or guest (`requireMember`: `not_found` for a private space, `forbidden` for a public one);
  - `space-{id}` must carry the path space id, else `validation_failed`;
  - `zone-{id}` must be a zone of that space, else `not_found`, and the caller must have an open `zone_visits` row in it, else `forbidden`.
- Nothing stores who is on a stage yet, so `createMediaToken` always passes `onStage: false`; marked `TODO(spec/04 §8)`.

## Testing

`bun test packages/services/test/media`.
