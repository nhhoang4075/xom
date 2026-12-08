# path

Purpose: pure rules for showing the route of an auto-walk (`spec/11-screens.md` flow L4: faint dots on the map).

| File | What it does |
|---|---|
| `path-dots.ts` | `pathDots(route)`: one dot every 16 world px along the route, counted back from the destination so the dots stay still while the avatar walks over them |
| `destination-marker.ts` | `markerFrame`: size and opacity of the four-corner destination marker at a given age |

The route comes from `WorldViewSource.path()`; `scene/path-overlay.ts` draws it. Tests: `test/path/`.
