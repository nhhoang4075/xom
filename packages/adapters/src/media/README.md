# Media adapters

Purpose: sign the LiveKit token that lets one user join one media room (spec/04 §8 "Media"). The server never touches the media itself; the browser connects to LiveKit with this token.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `livekit.ts` | `LiveKitMediaProvider` (options `LiveKitOptions`: `url`, `apiKey`, `apiSecret`), using `livekit-server-sdk`. | `MediaProvider` (`@xom/core/ports/media`) |
| `fake.ts` | `FakeMediaProvider`, `FAKE_MEDIA_URL`: returns a deterministic token string, makes no network call, keeps every request in `signed`. | `MediaProvider` |

## Notes

- The LiveKit token carries `identity` (the user id), `name` (the display name), the room, `roomJoin`, `canSubscribe: true` and `canPublish` / `canPublishData` set to the same value. LiveKit grants every permission a token leaves out, so `canPublish: false` is written explicitly.
- The lifetime comes from `ttlSeconds` (callers pass 3600, spec/01 security table).
- `createMedia` picks the real adapter only when `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are all set; see `../README.md`.

## Testing

`test/media-contract.ts` runs against both adapters; `test/adapters.test.ts` decodes the signed LiveKit JWT with a fixed test key and checks the boot rules of `createMedia`. No network is used.
