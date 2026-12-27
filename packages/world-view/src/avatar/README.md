# avatar

Purpose: pure level-of-detail and occlusion rules for what is drawn with an avatar: the name under the feet, the chat bubble, the walk animation, the hover reveal and the occlusion test (`spec/12-world.md` §5 and §6, `spec/13-avatar.md` §2, `spec/04-realtime.md` §9). The drawing itself is in `src/scene/`; the look of the body is in `src/look/`.

## Files

| File | What it does |
|---|---|
| `label-rules.ts` | `nameVisible`, `bubbleAlive`, `bubbleVisible`, `bubbleLines`, `bubbleText`, `labelExpired` and their constants |
| `avatar-alpha.ts` | `avatarAlpha`: the fade-in alpha, lowered for a dimmed avatar (connection lost). |
| `focus-icon.ts` | `focusIconVisible(level, presence, activity)`: when the headphones icon of a `focusing` avatar shows |
| `level-animation.ts` | `avatarAnimationKey(lookKey, level, walking, direction)`, the reduced walk (`MID_WALK_COLUMNS`, `MID_WALK_FPS`, `reducedWalkFrames`, `reducedWalkKey`) |
| `hover.ts` | `hoveredTarget(pointer, targets, zoom)`: which avatar dot the pointer is on at far zoom |
| `occlusion.ts` | `bodyBox`, `overlapsOver`, `occludedAvatars` and the constants of the occlusion copy (`OCCLUSION_ALPHA`, `OCCLUSION_TINT`, `MAX_OCCLUDED_AVATARS`) |

## Rules

- A bubble lives 4000 ms (`BUBBLE_LIFETIME_MS`, taken from `CHAT.bubbleMs` of `@xom/core/rules/limits`) from the arrival time `at`, which the web model stamps with its local clock (`performance.now()`), the same clock as the `now` the scene passes. A newer message replaces the bubble and restarts the 4 s.
- Levels: `near` shows the bubble on up to 2 lines (text cut at 90 characters), `mid` on 1 line (28 characters), `far` hides it.
- Names: `near` shows everyone; `mid` shows the own avatar and people in the same zone as the viewer; `far` shows the name of the avatar under the pointer only (mouse hover, or a finger that is down). Friends are not in the client model yet, so they are not part of the `mid` rule (the spec asks for friends at `mid`; that waits for the friends list).
- Account display settings (F-ACC-04), read every frame through `WorldViewSource.display()`: `showChatBubbles` off hides bubbles at every level; `showNamesAtMidZoom` off hides every name at `mid`, the own one included, and leaves `near` and the `far` hover unchanged.
- Focusing icon (F-WLD-04, F-FOC-01): inside the name tag, before the name, so it shows only while the name shows; never at `far` and not for offline people, the same rule as `PresenceMark` of `@xom/ui`. Who may see the activity is decided by the server.
- Hover: the pointer must be within 16 screen px (`HOVER_RADIUS_PX`) of the avatar dot; the nearest dot wins. The reach scales with `1 / zoom`.
- Walk animation: at `mid` only walk frames 1 and 4 play (`spec/13-avatar.md` §2), that is columns 0 and 3 of the walk row. They run at `10 * 2 / 6` frames per second so the stride stays 0.6 s; the spec gives no rate for the reduced walk. `near` and `far` play the full walk; idle is the same at every level.
- Occlusion (`spec/12-world.md` §5): the body box is 24 x 56 px, centred on the foot point and rising from it. These sizes are a choice of this code, taken from the ghost test of the design prototype `design/world-preview.html` (12 x 28 art px). `overlapsOver` is true when the box overlaps a non-empty tile of the `over` grid (edges that only touch do not count). `occludedAvatars` looks at the first 3 candidates only. The scene passes the own avatar, which is also the avatar the camera follows; nobody else is a candidate yet because the view data has no speaking flag.
- `labelExpired`: a name label hidden for 10 s (`HIDDEN_LABEL_TTL_MS`) is destroyed, so 50 names do not stay allocated at far zoom (`spec/12` §10). The 10 s is a choice of this code, the spec gives no number.
- The module is pure: it does not import Phaser.

## Testing

`test/avatar/`: `label-rules.test.ts` (the 4 s limit, restart on a newer message, lines and cut length per level, name visibility per level including the far hover, label expiry), `focus-icon.test.ts` (levels and activities), `level-animation.test.ts` (reduced walk frames and rate, animation key per level), `hover.test.ts` (reach in screen px at several zooms, nearest wins), `occlusion.test.ts` (alpha 0.35, cap of 3, body box, edge cases of the overlap test).
