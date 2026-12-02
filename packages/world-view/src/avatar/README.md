# avatar

Purpose: pure level-of-detail rules for what is drawn next to an avatar: the name under the feet and the chat bubble (`spec/12-world.md` §6, `spec/04-realtime.md` §9). The drawing itself is in `src/scene/`; the look of the body is in `src/look/`.

## Files

| File | What it does |
|---|---|
| `label-rules.ts` | `nameVisible`, `bubbleAlive`, `bubbleVisible`, `bubbleLines`, `bubbleText`, `labelExpired` and their constants |

## Rules

- A bubble lives 4000 ms (`BUBBLE_LIFETIME_MS`) from the arrival time `at`, which the web model stamps with its local clock (`performance.now()`), the same clock as the `now` the scene passes. A newer message replaces the bubble and restarts the 4 s.
- Levels: `near` shows the bubble on up to 2 lines (text cut at 90 characters), `mid` on 1 line (28 characters), `far` hides it.
- Names: `near` shows everyone; `mid` shows the own avatar and people in the same zone as the viewer; `far` shows none. Friends are not in the client model yet, so they are not part of the `mid` rule, and the hover reveal at `far` is not built.
- `labelExpired`: a name label hidden for 10 s (`HIDDEN_LABEL_TTL_MS`) is destroyed, so 50 names do not stay allocated at far zoom (`spec/12` §10). The 10 s is a choice of this code, the spec gives no number.
- Today the camera only uses zoom 1 and 0.75, both `near`. `mid` and `far` apply when the zoom presets of step 4 of the plan arrive.
- The module is pure: it does not import Phaser.

## Testing

`test/avatar/label-rules.test.ts`: the 4 s limit (3999 ms alive, 4000 ms gone), restart on a newer message, lines and cut length per level, name visibility per level, label expiry.
