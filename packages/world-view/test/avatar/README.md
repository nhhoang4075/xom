# packages/world-view/test/avatar

Tests of avatar drawing rules.

## Files

| File | Covers |
| --- | --- |
| `focus-icon.test.ts` | Focusing icon: which activity and zoom levels show it, and its place above the name and REC badge. |
| `hover.test.ts` | `hoveredTarget`: no hover without a pointer, and which avatar the pointer is over. |
| `label-rules.test.ts` | Chat bubble lifetime of 4000 ms (spec/12 section 6, spec/04 section 9). |
| `level-animation.test.ts` | Walk animation by zoom level: at mid zoom only walk frames 1 and 4 play (spec/13 section 2). |
| `occlusion.test.ts` | Occlusion constants: the copy is drawn at alpha 0.35 for at most 3 avatars (spec/12 section 5). |

## Testing

Run with `bun test` in `packages/world-view`.
