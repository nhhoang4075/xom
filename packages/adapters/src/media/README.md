# Media adapters

Purpose: sign the LiveKit token that lets one user join one media room (spec/04 §8 "Media"), remove a user from a room, and the browser client that joins the room with that token. The server never touches the media itself.

## Files

| File | Implements | Port |
| --- | --- | --- |
| `livekit.ts` | `LiveKitMediaProvider` (options `LiveKitOptions`: `url`, `apiKey`, `apiSecret`), using `livekit-server-sdk` to sign tokens, remove participants and mute the microphone publication in a media room. | `MediaProvider` (`@xom/core/ports/media`) |
| `livekit-webhook.ts` | Verifies the signature and exact request body using the SDK and extracts single-file egress metadata in nanoseconds and bytes through `recorder/egress-report.ts`; an egress still running is `unsupported` here. | API webhook authentication |
| `fake.ts` | `FakeMediaProvider`, `FAKE_MEDIA_URL`: returns a deterministic token string, makes no network call, keeps every request in `signed`, `removed` or `muted`. | `MediaProvider` |
| `livekit-client.ts` | `LiveKitMediaClient`, `createLiveKitMediaClient`, using `livekit-client` (browser only). | `MediaClient` (`@xom/core/ports/media-client`) |
| `camera-background.ts` | `CameraBackgroundEffect`, `startCameraBackgroundPreview`, using `@livekit/track-processors` (MediaPipe). Loaded with `import()` only when a background is chosen. | used by `livekit-client.ts` and the web preview |
| `frame-rate-watch.ts` | `FrameRateWatch`: counts processed frames and applies `isCameraBackgroundTooSlow`; skips the first 2 seconds, a hidden page and a camera that is off. | — |
| `fake-client.ts` | `FakeMediaClient`, `createFakeMediaClientFactory`, `colourOf`: a coloured box with a name. Your own preview is not part of the client: the web opens it itself, so it survives room switches. Remote people are simulated with `joinRemote`, `updateRemote`, `leaveRemote`; failures with the `connectError`, `connectDetail` and `deviceErrors` options; a lost connection with `simulateDisconnect(cause, detail)`; every call is recorded (`connectCalls`, `subscriptions`, `volumes`, `deviceChoices`). | `MediaClient` |

## Notes

- `LiveKitMediaClient` connects with `autoSubscribe: false`: it subscribes to a person's microphone and camera only when `setSubscription` asks for it, so proximity decides what is received. A subscribed microphone is played through an `<audio>` element the client adds to the page and removes when the subscription ends; if the browser blocks autoplay, the next click or key press starts it. `onDisconnected` reports `removed` for LiveKit's `PARTICIPANT_REMOVED` and `dropped` for any other reason, with the disconnect reason name; failed connections include the LiveKit exception message. A device error (`permission_denied`, `device_missing`, `device_in_use`) comes from `MediaDeviceFailure`. Import it through the subpath `@xom/adapters/media/livekit-client` so that the web bundle does not pull in the server adapters. The web picks the fake client when the granted `url` is `FAKE_MEDIA_URL` (the url the fake token provider returns).

- The LiveKit token carries `identity` (the user id), `name` (the display name), the room, `roomJoin`, `canSubscribe: true` and `canPublish` / `canPublishData` set to the same value. LiveKit grants every permission a token leaves out, so `canPublish: false` is written explicitly.
- The lifetime comes from `ttlSeconds` (callers pass 600, spec/01 security table).
- `removeParticipant` calls `RoomServiceClient.removeParticipant` with `revokeTokenTs` set to `revokeBeforeMs` in whole unix seconds, so LiveKit refuses tokens whose `nbf` is earlier. A Twirp `not_found` answer counts as done only after `listParticipants` confirms the media room is gone or the participant is absent; if the participant is still listed, or the check fails, the original error is thrown so the removal is retried. Any other error is thrown. The SDK turns the `ws(s)` `LIVEKIT_URL` into `http(s)` itself.
- `createMedia` picks the real adapter only when `LIVEKIT_URL`, `LIVEKIT_API_KEY` and `LIVEKIT_API_SECRET` are all set; see `../README.md`.

## Call quality (F-MED-06)

- Send quality (`setSendQuality`, from `DeviceSettings.videoSend`) caps the camera by its capture size, because the top simulcast layer is the captured resolution: `saver` captures 180p without simulcast, `standard` captures 360p with the 180p layer, `auto` and `high` capture 720p with the 180p and 360p layers (180/360/720, VP8). `auto` and `high` publish the same layers: the difference is only in the UI, which offers `high` on a good network. A camera that is already on is turned off and on again, because layers are fixed at publish time. The mapping is `cameraPlanOf`.
- Receive quality (`setReceiveVideoQuality`): `low` calls `setVideoQuality(LOW)` on every subscribed camera (the lowest simulcast layer); `auto` goes back to `HIGH`, and `adaptiveStream` still picks the layer by element size. `audio_only` is handled by the session, which never subscribes to video.
- Network: `onNetworkChanged` follows `ConnectionQualityChanged` of the local participant: `poor` and `lost` give `poor`, `excellent` and `good` give `good`; `unknown` is ignored. The fake client has `setNetwork`, `sendQualities` and `receiveVideoQuality`.

## Camera background (F-MED-04)

- Everything runs in the browser; no frame leaves the machine unprocessed for this. The wasm files and the segmentation model come from the library's default hosts (jsDelivr and Google Storage), requested only when a background is turned on.
- A camera turned on with a background is published only after its first processed frame, so others never see the real room. If the background cannot start, the camera is published without it and `onCameraBackgroundStopped` says why.
- `saver` and `standard` normally capture at 20 FPS, which could never reach 24, so `cameraCaptureOf` captures at 30 FPS while a background is on. The published frame rate does not change.
- Changing the background while the camera is off unpublishes the stopped track, so that the next start goes through the same path.
- `BLUR_RADIUS` (light 10, strong 25) is the implementer's choice.

## Screen sharing (F-MED-05)

- `setScreenShareEnabled(enabled, mode)` uses `screenSharePlanOf` (`"text"` -> 1080p at 15 fps with `contentHint: "detail"`; `"video"` -> 1080p at 30 fps with `contentHint: "motion"`). Stopping from the browser's native banner fires `LocalTrackUnpublished` and notifies `onScreenShareEnded`. Explicit browser picker dismissal (`NotAllowedError` with the message "Permission dismissed", `isScreenPickerCancel`) returns `{ok: false, error: "cancelled"}`. Generic `NotAllowedError` messages and system or policy denials stay `permission_denied`; generic capture aborts are not assumed to be dismissal.
- Subscribing to `screenShare` in `setSubscription` subscribes/unsubscribes `Track.Source.ScreenShare`, and `attachScreenShare` renders the track with `objectFit: "contain"`. `FakeMediaClient` mirrors this with `screenShareCalls`, `stopLocalScreenShare`, and `attachScreenShare`.

## Testing

`test/media-contract.ts` runs against both adapters; `test/adapters.test.ts` decodes the signed LiveKit JWT with a fixed test key and checks the removal request (with `fetch` replaced) and the boot rules of `createMedia`. `test/livekit-client.test.ts` emits room events on `LiveKitMediaClient` and checks the audio elements. No network is used.
