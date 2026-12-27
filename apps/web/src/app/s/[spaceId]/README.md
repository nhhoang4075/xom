# s/[spaceId]

The space screen `/s/<spaceId>` (S10, spec/11): map, HUD (room lock and knock prompts), members and chat.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `SpacePage`: loads the space and members, opens the world socket, routes keys and auto-walk to movement intents and runs a 1 Hz tick. |
| `space-screen.module.css` | Screen shell and map stage. |
| `prejoin/` | S9 device check at `/s/<spaceId>/prejoin`: camera preview, mic level, pickers, "Vào xóm". Invite and create-space flows redirect here. |
| `_components/` | Map, chat, members, knock cards and the HUD; see its README. |

## Data flow

- REST: `GET /spaces/:id` and `GET /spaces/:id/members`.
- Media: the page builds one `MediaSession`, passes every server message to it and wraps the screen in `MediaProvider` (`useMedia()`), with the `M` and `C` keys active only while the map has focus.
- Realtime: `WorldClient` (`#src/lib/world/client.ts`) feeds `space:snapshot`, `avatars:delta`, `zone:*` and `chat:*` into `WorldModel`. The page sends `avatar:move`, `chat:send`, `zone:lock`, `zone:unlock` and knock answers.
- A `?dm=<userId>` link is consumed once per xóm route load, removed with `replaceState`, and opens the Chat panel through the same action used by the People panel when the target is a current member.
- A `?goToMeetup=<meetupId>&startsAt=<ms>` link (event reminder) is read once the map and the first snapshot are ready: the event is loaded again, the link is removed with `replaceState`, and the avatar walks to the room the event has now. When it was cancelled, moved to another time, has no room or cannot be loaded, the calendar opens instead.
- The server decides all state. The client only stores what it received and predicts its own avatar.

## Notes

- Movement keys (WASD and arrows) count only while the map has focus and the user is not typing (spec/10-ui.md section 7.1).
- A click or tap on the map calls `model.walkTo(point)`; the auto-walk then answers each tick with the same `dx`, `dy` intent keys give, so it sends the same `avatar:move`. A movement key, a lost connection, a new snapshot or `zone:blocked` ends it.
- The predictor uses the same template map as the server, so there is no prediction until the map is known.
- A 1 Hz tick expires timed prompts (blocked hint, knock expiry) without new messages.

- The prejoin toggles only preview a device; a xóm always starts with mic and camera off. `SpaceEntryGate` routes entry through prejoin unless the browser-only `DeviceSettings.skipPrejoin` is on. The gate preserves the requested in-xóm route after the device check.

## Testing

Logic used here is tested in `apps/web/test/` (`world-client-tick.test.ts`, `client-logic.test.ts`).
