# Media feature

Purpose: the REST fallback that signs a MediaToken when the client did not get `media:granted` from world. Spec: `spec/05-api.md` media rows, `spec/04-realtime.md` §8.

## Files

| File | Responsibility |
| --- | --- |
| `media.controller.ts` | `POST /v1/spaces/:spaceId/media-tokens`: Bearer, status 201, 30 requests per minute per user (from the contract). Calls `createMediaToken`. |
| `media.module.ts` | Lists `MediaController`. |

## Notes

- The checks (member or guest, the open zone visit, the room belonging to the space) are in `packages/services/src/media/`; the controller only validates with `contract("createMediaToken")` and injects `DB`, `CLOCK` and `MEDIA`.
- `POST /webhooks/livekit` is in the contract but not built yet; nothing consumes it.
