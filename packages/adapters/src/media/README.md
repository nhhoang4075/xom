# Media adapters

Purpose: sign the LiveKit token that lets one user join one media room (spec/04 §8 "Media"), and the browser client that joins the room with that token. The server never touches the media itself.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `livekit.ts` | `LiveKitMediaProvider` (options `LiveKitOptions`: `url`, `apiKey`, `apiSecret`), using `livekit-server-sdk`. | `MediaProvider` (`@xom/core/ports/media`) |
| `fake.ts` | `FakeMediaProvider`, `FAKE_MEDIA_URL`: returns a deterministic token string, makes no network call, keeps every request in `signed`. | `MediaProvider` |
| `livekit-client.ts` | `LiveKitMediaClient`, `createLiveKitMediaClient`, using `livekit-client` (browser only). | `MediaClient` (`@xom/core/ports/media-client`) |
| `fake-client.ts` | `FakeMediaClient`, `createFakeMediaClientFactory`, `colourOf`: a coloured box with a name. Remote people are simulated with `joinRemote`, `updateRemote`, `leaveRemote`; failures with the `connectError`, `deviceErrors` and `supportsTokenSwap` options; every call is recorded (`connectCalls`, `subscriptions`, `volumes`, `deviceChoices`, `tokenUpdates`). | `MediaClient` |

## Notes

- `LiveKitMediaClient` connects with `autoSubscribe: false`: it subscribes to a person's microphone and camera only when `setSubscription` asks for it, so proximity decides what is received. It cannot swap the token on a live connection, so `updateToken` returns `false` and the caller reconnects. A device error (`permission_denied`, `device_missing`, `device_in_use`) comes from `MediaDeviceFailure`. Import it through the subpath `@xom/adapters/media/livekit-client` so that the web bundle does not pull in the server adapters. The web picks the fake client when the granted `url` is `FAKE_MEDIA_URL` (the url the fake token provider returns).

- The LiveKit token carries `identity` (the user id), `name` (the display name), the room, `roomJoin`, `canSubscribe: true` and `canPublish` / `canPublishData` set to the same value. LiveKit grants every permission a token leaves out, so `canPublish: false` is written explicitly.
- The lifetime comes from `ttlSeconds` (callers pass 3600, spec/01 security table).
- `createMedia` picks the real adapter only when `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are all set; see `../README.md`.

## Testing

`test/media-contract.ts` runs against both adapters; `test/adapters.test.ts` decodes the signed LiveKit JWT with a fixed test key and checks the boot rules of `createMedia`. No network is used.
