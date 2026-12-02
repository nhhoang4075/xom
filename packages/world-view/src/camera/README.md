# camera

Purpose: camera zoom rules for the world view (`spec/12-world.md` §3.1 and §6).

## Files

| File | What it does |
|---|---|
| `zoom.ts` | `NEAR_ZOOM`, `SMALL_SCREEN_ZOOM`, `SMALL_SCREEN_MAX_WIDTH`, `defaultZoom(widthPx)`, `indicatorScale(zoom)`, `zoomLevel(zoom)` |

## Rules

- Level `near` is zoom 1, which is 32 px per tile on screen.
- A view narrower than 480 CSS px starts at zoom 0.75.
- Map indicators (name, label, bubble) are scaled by `1 / zoom`, so they keep the same size on screen at every zoom (`spec/12-world.md` §6).
- `zoomLevel` maps the zoom to `near`, `mid` or `far` by pixels per tile (`zoom * 32`): from 24 is `near`, from 16 is `mid`, under 16 is `far` (`spec/12-world.md` §1.1). Zoom 0.75 is exactly 24 px, so it is still `near`.
- The module is pure: it does not import Phaser.

## Testing

`test/camera/zoom.test.ts`: `defaultZoom` is 1 from 480 px up and 0.75 under 480 px; `indicatorScale` is the inverse of the zoom; `zoomLevel` changes level at 24 and 16 px per tile.
