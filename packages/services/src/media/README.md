# Media use cases

Purpose: sign the MediaToken (a LiveKit token for one user into one media room) after the rules say the user may join, and remove a user from a room. World and api share `signMediaGrant`; the REST fallback adds the permission checks. It also holds the database side of the zone recorder that `apps/world` runs (F-MED-11): world is the only writer of `recordings` for the consent, start, stop and finish of a recording (spec/03 §5).

## Files

| File | Exports | Responsibility |
| --- | --- | --- |
| `media-grant.ts` | `signMediaGrant`, `createMediaToken`, `removeFromMediaRoom`, `MediaGrantInput`, `MediaRemovalInput` | Signing, removal and the REST use case behind `POST /spaces/:spaceId/media-tokens`. |
| `recordings.ts` | `listSpaceRecordings`, `getRecordingDownload`, `getRecordingPlayback`, `deleteRecording` | The list shows `processing`, `ready` and started `failed` recordings during the 30-day window; `sizeBytes` only when ready, `durationMs` from start to stop until then. Download (attachment) and playback (inline) sign only ready recordings. Owner and admin can set only `deleted_at`. |
| `recording-key.ts` | `isRecordingKey` | Checks the space prefix and MP4 key before storage access. |
| `recording-cleanup.ts` | `purgeExpiredRecordings` | Locks each eligible row, deletes the object, then deletes the row (spec 06 §3). |
| `recording-ended.ts` | `publishRecordingEnded`, `egressEndedData` | Matches a verified report to a recording and publishes the terminal event. `egressEndedData` is the shared check (room, object key, size, duration) that the World egress check also uses. World owns status changes. |
| `zone-recordings.ts` | `loadRecorderItem`, `loadBuiltInRecorders`, `insertPendingRecording`, `cancelPendingRecording`, `failRecordingStart`, `markRecordingStarted`, `markRecordingStopped`, `finishRecordingEgress`, `loadRecordingForEgress`, `listLiveRecordings`, `listProcessingRecordings`, `listStaleProcessingRecordings` | Loads placed built-in recorder SpaceItems for snapshots and moves the `recordings` row of a zone recording as `apps/world` runs it (spec/04 §11a). |

## Zone recordings

- Every write is conditional on the current status, so a repeated or late call changes nothing and returns `false` (or `ignored`). `pending` becomes `recording` (`started_at`, `egress_id`), `cancelled` (`end_reason` `declined`, `expired` or `emptied`) or `failed`; a row that never started keeps `ended_at` empty (spec/06). `recording` becomes `processing` with `ended_at` and the end reason (`stopped`, `emptied`, `time_limit`).
- `loadRecorderItem` returns the zone of a placed (not stored) item whose catalog `function` is `recorder`, and whether the user hosts a meetup of that zone that is live now (not cancelled, `starts_at <= now < ends_at`). Only nonrecurring events qualify (`rrule IS NULL`, spec/04 §11a).
- `loadBuiltInRecorders` returns the placed, not stored, built-in recorder SpaceItems for a space in the shape used by `space:snapshot`.
- `finishRecordingEgress` applies a `recording.egress_ended` report. `complete` or `limit_reached` without size or duration, or with a duration over 2 hours (the column limit), is `failed`. On a `processing` row the stop reason stays and the file becomes `ready` or `failed`. `limit_reached` or `failed` on a row that is still `recording` ends it now (`endedByProvider`): `ready` with `end_reason = limit_reached`, or `failed` with `end_reason = failed`. `complete` on a row that is still `recording` is ignored.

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
