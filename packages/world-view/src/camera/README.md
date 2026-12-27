# camera

Purpose: camera zoom and pointer gesture rules for the world view (`spec/12-world.md` §3.1 and §6). Pure: nothing here imports Phaser.

## Files

| File | What it does |
|---|---|
| `zoom.ts` | `NEAR_ZOOM`, `defaultZoom()`, `indicatorScale(zoom)`, `zoomLevel(zoom)` |
| `zoom-presets.ts` | `ZOOM_PRESETS`, `ZOOM_STOPS`, `stepStop`: the preset list and one step in or out |
| `zoom-state.ts` | `ZoomState`: the viewer's current preset |
| `zoom-gestures.ts` | `WheelStepper` and `PinchStepper`: turn wheel deltas and two-finger distances into one preset step |
| `tap-tracker.ts` | `TapTracker`: tells a click or tap (release within 8 screen px, one pointer, never dragged away) from a drag or pinch. The 8 px slop is a choice of this code |

## Rules

- Level `near` is zoom 1, which is 32 px per tile on screen.
- The zoom starts at 1 on every screen size.
- The stops are 2 and 1 (`near`), 0.5 (`mid`) and 0.25 (`far`): whole ratios of the 32 px art. There are three detail levels; the two near stops preserve the existing close zoom step. `MIN_ZOOM` is 0.25.
- A zoom step animates the camera over 400 ms, within the 300–500 ms range in `spec/10-ui.md` §4.4. Reduced motion cuts directly to the new zoom. Phaser updates the camera and overlays each frame at a 60 FPS target.
- `+` steps in, `-` steps out, and `0` returns to the near stop (`spec/10-ui.md` §7.1). The same actions are available through `WorldView.zoomIn`, `zoomOut` and `zoomNear`.
- A mouse wheel notch is 100 delta units (`WHEEL_STEP_DELTA`); smaller trackpad deltas are added up, and a step is followed by a 150 ms pause (`WHEEL_COOLDOWN_MS`) so a flick does not run through every preset. Scrolling up zooms in. A pinch steps when the finger distance changes by 1.25 times (`PINCH_STEP_RATIO`). These three numbers are choices of this code; the spec gives none.
- The choice is kept on resize. The chosen preset stays on resize.
- Map indicators (name, label, bubble) are scaled by `1 / zoom`, so they keep the same size on screen at every zoom (`spec/12-world.md` §6).
- `zoomLevel` maps the zoom to `near`, `mid` or `far` by pixels per tile (`zoom * 32`): from 24 is `near`, from 16 is `mid`, under 16 is `far` (`spec/12-world.md` §3.1). Zoom 0.75 is exactly 24 px, so it is still `near`.
- `pixelArt: true`, `roundPixels: true` and the whole-pixel camera follow are set in `src/create-world-view.ts` and `src/scene/world-scene.ts`.

## Testing

`test/camera/`: `zoom.test.ts` (default zoom, indicator scale, level thresholds), `zoom-presets.test.ts` (the two presets and their levels, steps), `zoom-state.test.ts` (default, steps), `zoom-gestures.test.ts` (wheel accumulation and cooldown, pinch ratio), `tap-tracker.test.ts` (tap, drag, pinch).
