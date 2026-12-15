# Media tests

Purpose: suites for `src/media/`. The rules are in `src/media/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `media-grant.test.ts` | Postgres, suffix `media_grant` | `signMediaGrant`: expiry of 3600 s, identity and name, `canPublish` per zone mode. `createMediaToken`: member and guest allowed, stranger refused, `space-*` id must equal the path, `zone-*` needs an open zone visit, zones of another space and unknown zones give `not_found`, quiet and stage zones give `canPublish: false`. |
| `zone-recordings.test.ts` | Postgres, suffix `media_zone_recordings` | `loadBuiltInRecorders` (placed built-in meeting room B recorder as a snapshot SpaceItem), `loadRecorderItem` (recorder only, same space, not stored, live event host), the pending, cancelled, failed, recording and processing transitions and their `ended_at` rules, one live row per recorder, `listLiveRecordings`, and `finishRecordingEgress` for `complete`, `limit_reached` and `failed` on `processing` and `recording` rows, missing size or duration, a duration over 2 hours, and ignored reports. |

## Testing

`bun test packages/services/test/media`, or `bun run check`.
