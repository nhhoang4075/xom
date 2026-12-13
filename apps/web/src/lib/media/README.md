# lib/media

Purpose: the browser side of calls with no React: the session that joins media rooms from the world's `media:granted` and `media:revoked`, the proximity wiring, microphone and camera, and the choice between the fake and the real client. Rules and numbers come from `@xom/core/rules/proximity`; the port is `@xom/core/ports/media-client`.

## Files

| File | Responsibility | Non-obvious knowledge |
| --- | --- | --- |
| `session.ts` | `MediaSession`, `IDLE_MEDIA_SNAPSHOT` | One session per space page. Feed every server message to `handleMessage`; call `tick()` about every 250 ms (the provider does). `media:granted {zoneId: null}` joins `space-{spaceId}` (proximity); a zone grant leaves the space room (so the lobby never hears a zone) and joins the zone room, where everyone in the room is received. `media:revoked` leaves that room at once and returns to the space room from the stored space grant (it asks `media:renew` when that grant has expired). A renewed grant for the connected room does not reconnect; the new token is kept for a later reconnect. It reconnects quietly only when `canPublish` changed. A dropped disconnect from the active room schedules one reconnect after 2 seconds while the page is visible; an expired grant is renewed first. A failed attempt leaves the room failed and records the error detail. `retry()` clears the room error and reconnects with the current grant, renewing it first when expired. When the server removes the participant from a zone room, the session returns to the space room. `tick()` sends `media:renew` when 5 minutes or less remain, at most once per 10 s. After the socket resumes (`space:snapshot`) the zone room is not granted again by the server, so the session renews it; if the world says the user is no longer in that zone it returns to the space room. The stored `videoSend` is passed to the client at connect and again whenever the stored settings change; `videoReceive` `data_saver` asks the client for the lowest video layer and `audio_only` subscribes to no video; `setVisibleVideoUsers` further narrows video to the people shown in the video grid overlay. The microphone and camera wishes survive a room change; a room with `canPublish = false` forces them off and the controls report `canPublish: false`, and leaving restores the wish. Both are off at start: `DeviceSettings` has no on/off default (see the PR notes). |
| `send-quality.ts` | `sendQualityOptions`, `suggestsSaver` | Pure rules for the outgoing quality: "Cao" is listed only when the network is `good` (or already chosen); the weak-network suggestion fires once per change to `poor`, never when `saver` is chosen. |
| `types.ts` | `MediaSnapshot`, `MediaParticipantView`, `MediaErrorView`, `MediaSessionDeps`, `MediaWorldSource` | Types only. Errors are typed values (`kind`, `code`), never text. |
| `client-loader.ts` | `loadMediaClientFactory` | Picks the fake client when the granted `url` is `FAKE_MEDIA_URL` (what the fake token provider returns when no LiveKit variables are set on the server), otherwise the real `livekit-client` one, loaded with a dynamic `import()` so it stays out of the first bundle. |
| `world-source.ts` | `mediaWorldSource` | Adapts `WorldModel` (self zone, avatar positions in pixels, display name and handle by user id). |
| `media-keys.ts` | `mediaKeyAction` | `M` (mic) and `C` (camera), by `event.code`; ignored with Ctrl, Meta or Alt, on key repeat, and while the target is an input, textarea, select or `contenteditable`. |
| `device-settings.ts` | `deviceSettingsStore` | The stored `DeviceSettings` (key `xom:device-settings`, from the protocol). |

## Hook contract (`useMedia()` from `#src/providers/use-media.ts`)

| Field | Meaning |
| --- | --- |
| `rooms` | `{space, zone}`, each `idle` / `connecting` / `connected` / `failed`. `activeRoom` is `space`, `zone` or `null`. |
| `canPublish` | The active room lets this user speak. When `false`, the controls must be disabled. |
| `canShareScreen` | `true` only while connected to a zone room with `canPublish: true` (F-MED-05). |
| `network` | `good`, `poor` or `unknown` (until the first measurement): the quality of this user's own connection, for the UI to offer `Cao` or suggest `Tiết kiệm`. The session never changes a setting by itself. |
| `localMic`, `localCamera` | What is really on now. |
| `localScreenShare` | Whether the local user is currently sharing their screen (`boolean`). |
| `toggleMic()`, `toggleCamera()` | Same as keys `M` and `C`. No-op when `canPublish` is `false`. |
| `startScreenShare(mode)`, `stopScreenShare()` | Starts or stops sharing the screen in the active zone room (`"text"` 1080p15 or `"video"` 1080p30). Leaving the zone or losing the room clears it. |
| `participants` | People received now (in range in the space room, everyone in a zone): `userId`, `displayName`, `handle`, `speaking`, `micOn`, `cameraOn`, `videoActive`, `screenShareOn`, `screenShareActive`, `volume` (0 to 1, after distance and master volume), `distanceTiles` (space room only), `attachVideo(element)` and `attachScreenShare(element)` which draw the stream into the element and return the function that detaches it. |
| `setVisibleVideoUsers(userIds \| null)` | For the video grid overlay: while a list is set, video is subscribed only for those users and only when the normal rule (`videoReceive` not `audio_only`, in range or in the zone, 12 nearest) also allows it; everyone else gets no video, audio is unchanged. `null` (the default, set again when the overlay closes) restores the normal rule. Applied at once, and a no-op for an equal set; unknown ids are ignored. |
| `retry()`, `errors`, `clearError(kind)` | `retry()` clears a room error and reconnects the active room. Errors are typed: `kind` is `microphone`, `camera`, `screen`, `speaker` or `room`; `code` is `permission_denied`, `device_missing`, `device_in_use` or `connection_failed`. Cancelling the screen picker adds no error. Room errors may include a developer-only `detail`; the UI does not show it. |

## Testing

`apps/web/test/media-session.test.ts` drives `MediaSession` with the fake client; `apps/web/test/stored-state.test.ts` covers the storage helper.
