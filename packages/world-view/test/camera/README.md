# packages/world-view/test/camera

Tests of camera bounds and zoom.

## Files

| File | Covers |
| --- | --- |
| `camera-bounds.test.ts` | `cameraBounds`: when the map fills the view the bounds are the map plus its margin. |
| `zoom-gestures.test.ts` | `WheelStepper`: one mouse notch moves one preset; up zooms in, down zooms out. |
| `zoom-presets.test.ts` | Fixed presets 2, 1.5, 1, 0.75, 0.625, 0.5, 0.375 and 0.25 (spec/12 section 3.1). |
| `zoom-state.test.ts` | `ZoomState`: starts near 1, or 0.75 under 480 px wide. |
| `zoom.test.ts` | `defaultZoom`: 1 from 480 px wide up. |

## Testing

Run with `bun test` in `packages/world-view`.
