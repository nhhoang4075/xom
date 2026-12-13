# packages/world-view/test/emote

Tests of the emote registry and frame rules.

## Files

| File | Covers |
| --- | --- |
| `emote-art.test.ts` | `EMOTE_ART_KEYS` and `isEmoteArtKey`: the six keys in order |
| `emote-frame.test.ts` | `emoteFrame`: lifetime, zoom sizes, scale-in and reduced motion |
| `cubic-bezier.test.ts` | `cubicBezier`: end points, linear curve and the spring overshoot |

## Testing

Run with `bun test` in `packages/world-view`.
