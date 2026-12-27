# Avatar

Purpose: The life of one avatar in a space: join and leave, input buffering, one movement step, unstuck and presence. Part of the pure simulation (see `../README.md`).

## Files

| File | Role | Non-obvious knowledge |
| --- | --- | --- |
| `avatar-lifecycle.ts` | Join, resume, leave, disconnect, removal | A disconnected avatar leaves when the grace expires (checked by the tick). Removal cancels the user's knocks before leaving the zone. |
| `avatar-inputs.ts` | Input buffering and input stats | An input is stored under its tick label; a stale label counts as late, a label too far ahead is dropped. |
| `avatar-unstuck.ts` | Handles `avatar:unstuck` | Enforces the per-user cooldown, clears inputs and intent, selects a free lobby spawn, and uses the normal zone exit path. |
| `avatar-move-out.ts` | `moveOutOfZone`: puts an avatar just outside its zone | Used when someone refuses a recording while consent is pending (spec/04 §11a). Searches walkable tiles from the foot tile for the nearest free tile in no zone, with no avatar on it; falls back to a free lobby spawn, then to the join position. Clears inputs and uses the normal zone exit path (`zone:left`, the `zone_left` fact). |
| `avatar-move-out.ts` | `moveOffPlacedShapes`: puts an avatar beside an item that was placed on it | Same search, for the nearest free tile in the avatar's own zone (or lobby), so no zone event is sent; the fallback is the same lobby spawn. |
| `avatar-step.ts` | Moves one avatar and sends `zone:blocked` | `canKnock` is true only for a locked zone with no active knock and a history that allows one. A refusal with reason `recording` also gives the person an offer and sends `recorder:consent_requested` (see `offerRecording`). |
| `avatar-look.ts` | Replaces the look of an avatar | Sends `avatar:look_changed` to the whole space; nothing for a user without an avatar. |
| `avatar-presence.ts` | Presence state and activity; `publishing` (microphone, camera or screen share on) | Presence changes only mark the user dirty; the tick sends them. `media:set_publishing` sends `media:publishing_changed` at once, only on a change; a dropped connection turns it off and it stays off during grace. |
