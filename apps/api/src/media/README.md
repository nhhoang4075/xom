# Media feature

The API signs media tokens, authenticates LiveKit webhooks and serves private recordings. See `spec/05-api.md` and `spec/04-realtime.md` §8 and §11a.

## Files

| File | Responsibility |
| --- | --- |
| `media.controller.ts` | `POST /v1/spaces/:spaceId/media-tokens`: Bearer, status 201, 30 requests per minute per user (from the contract). Calls `createMediaToken`. |
| `media.module.ts` | Registers both media controllers. |
| `recordings.controller.ts` | Lists recordings, signs attachment downloads and handles early deletion (F-MED-11). |

## Notes

- The checks (member or guest, the open zone visit, the room belonging to the space) are in `packages/services/src/media/`; the token handler only validates with `contract("createMediaToken")` and injects `DB`, `CLOCK` and `MEDIA`.
- `POST /v1/webhooks/livekit` accepts signed LiveKit JSON and passes verified egress results to the recording service. The guard rejects requests when the key pair is absent.
- In the HTTP tests, use locally signed synthetic webhook bodies, a fixture recorder and a disk object store. No LiveKit room or R2 bucket is needed.
