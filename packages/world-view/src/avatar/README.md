# avatar

Purpose: the placeholder body colour of an avatar, until layered avatar sprites exist (`spec/13-avatar.md`). Each person keeps one colour.

## Files

| File | What it does |
|---|---|
| `placeholder-color.ts` | `hueOf(userId)` gives a stable hue from 0 to 359. `placeholderColor(userId)` turns it into a 0xRRGGBB body colour |

## Non-obvious rules

- The hue comes from a hash of the user id, so the same user gets the same colour on every client and every visit.
- The colour is HSL with saturation 65% and lightness 50%. The hue is the only per-user value.
- The module is pure: it does not import Phaser.
- Hashing the empty string gives hue 0 (checked by a test).

## Testing

`test/avatar/placeholder-color.test.ts`: the hue is stable and within 0..359; hue 0 gives HSL(0, 65%, 50%) = rgb(210, 45, 45); different users usually get different colours.
