# camera

Purpose: camera zoom rules for the world view (`spec/12-world.md` §3.1 and §6).

## Files

| File | What it does |
|---|---|
| `zoom.ts` | `NEAR_ZOOM`, `SMALL_SCREEN_ZOOM`, `SMALL_SCREEN_MAX_WIDTH`, `defaultZoom(widthPx)`, `indicatorScale(zoom)` |

## Rules

- Level `near` is zoom 1, which is 32 px per tile on screen.
- A view narrower than 480 CSS px starts at zoom 0.75.
- Map indicators (name, label, bubble) are scaled by `1 / zoom`, so they keep the same size on screen at every zoom (`spec/12-world.md` §6).
- The module is pure: it does not import Phaser.

## Testing

`test/camera/zoom.test.ts`: `defaultZoom` is 1 from 480 px up and 0.75 under 480 px; `indicatorScale` is the inverse of the zoom.
