# Media tests

Purpose: suites for `src/media/`. The rules are in `src/media/README.md`.

## Files

| File | Database | What it covers |
| --- | --- | --- |
| `media-grant.test.ts` | Postgres, suffix `media_grant` | `signMediaGrant`: expiry of 3600 s, identity and name, `canPublish` per zone mode. `createMediaToken`: member and guest allowed, stranger refused, `space-*` id must equal the path, `zone-*` needs an open zone visit, zones of another space and unknown zones give `not_found`, quiet and stage zones give `canPublish: false`. |

## Testing

`bun test packages/services/test/media`, or `bun run check`.
