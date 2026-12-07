# s/[spaceId]

The space screen `/s/<spaceId>` (S10, spec/11): map, HUD (room lock and knock prompts), members and chat.

## Files

| File | Responsibility |
| --- | --- |
| `page.tsx` | `SpacePage`: loads the space and members, opens the world socket, routes keys to movement intents and runs a 1 Hz tick. |
| `_components/` | Map, chat, members, knock cards and the HUD; see its README. |

## Data flow

- REST: `GET /spaces/:id` and `GET /spaces/:id/members`.
- Media: the page builds one `MediaSession`, passes every server message to it and wraps the screen in `MediaProvider` (`useMedia()`), with the `M` and `C` keys active only while the map has focus.
- Realtime: `WorldClient` (`#src/lib/world/client.ts`) feeds `space:snapshot`, `avatars:delta`, `zone:*` and `chat:*` into `WorldModel`. The page sends `avatar:move`, `chat:send`, `zone:lock`, `zone:unlock` and knock answers.
- The server decides all state. The client only stores what it received and predicts its own avatar.

## Notes

- Movement keys (WASD and arrows) count only while the map has focus and the user is not typing (spec/10-ui.md section 7.1).
- The predictor uses the same template map as the server, so there is no prediction until the map is known.
- A 1 Hz tick expires timed prompts (blocked hint, knock expiry) without new messages.

## Testing

Logic used here is tested in `apps/web/test/` (`world-client-tick.test.ts`, `client-logic.test.ts`).
