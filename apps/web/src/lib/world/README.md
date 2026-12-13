# World client logic

Purpose: the browser side of the realtime world that has no React or DOM: socket client, input, tick runner, and `WorldModel`.

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `model.ts` | `WorldModel` | Client mirror of one space, fed by server messages. Holds `zoneAccess` (the zones the player may enter, from `space:snapshot.zoneAccess` and `zone:access_changed`); it is `null` until the server sends it, and then the client assumes access (the old behaviour). It feeds the predictor's zone entry check and registers the same built-in door gates as the server (`builtInDoorGates` from `@xom/core/sim`), so a door is predicted open only when the server would open it. Other avatars near a door are judged as members without any rights (the client does not know their role or access), so a locked or private zone door is predicted closed for them. `area:unlocked` unlocks the area on the client map during the session. The door state of that map is the one the world view draws (`isDoorOpen`, answered through `WorldViewSource.doorOpen`), and `doorHooks` runs `onOpen`/`onClose` once per door transition. The predictor works with map zone ids, so the zone id of the own avatar from the snapshot or a delta is turned into the map id through `mapKey` (`mapZoneIdOf`) before `reset` and `reconcile`; passing the database id made a user standing in a locked room look like a newcomer and be blocked while walking inside it. The map has template zone ids and the snapshot has database ids; they are matched by `mapKey`. Each avatar view keeps the server `elevation` (snapshot, `avatar:joined`, the fourth field of a delta row); the own avatar uses the predictor's elevation (`elevationOf`) for drawing, the press-to-use hint (only areas on that elevation) and door prediction. |
| `client.ts`, `tick-runner.ts`, `input.ts`, `backoff.ts` | Connection, tick loop, key input, reconnect delay | `steer` picks the intent of a tick: held movement keys win and cancel the auto-walk, otherwise the auto-walk answers. |
| `dm-thread-store.ts` | `DmThreadStore` | Merges REST history and realtime DMs by `chatMessageId`; optimistic entries reconcile through `clientMsgId`. |

`WorldModel.walkTo(point)` (world px, the foot point) starts an auto-walk (`AutoWalk` of `@xom/core/sim`) and returns whether a path was found; the world tap and a Minimap click call it. It plans with the model's own door gates and zone entry check, so it avoids what the movement step would refuse. A click where elevations overlap walks to the topmost one, through the stairs (spec/12 §3.2).

`WorldClient.unstuck()` sends `avatar:unstuck` with a `clientMsgId`; `WorldModel.unstuck()` cancels local auto-walk before the caller sends the request. A far own-avatar delta also cancels auto-walk and snaps to the server-selected position.

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `assets-url.ts` | `ASSETS_URL` | `parseAssetsUrl(process.env.NEXT_PUBLIC_ASSETS_URL)`; throws at module load on a non-https value. Passed to `createWorldView`, `createLookComposer` and `readSwatch` as `assetsUrl`. |
| `map-controls.ts`, `world-colors.ts`, `world-view-source.ts`, `chat-error.ts` | View helpers | |
| `minimap-point.ts` | `mapPreviewBox`, `minimapToWorld` | `mapPreviewBox` is the viewBox of `MapPreview` (the walkable bounds in world px). `minimapToWorld` undoes `preserveAspectRatio="xMidYMid meet"` for the drawn SVG rectangle, so it works at any Minimap size; a press in the letterbox around the map returns `null`. |

## Testing

Tests are in `apps/web/test/`. `world-door-gates.test.ts` drives a real `SpaceSim` and a `WorldModel` with the same inputs and compares door states and positions (no rubber band at private zones).
