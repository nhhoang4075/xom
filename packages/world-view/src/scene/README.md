# scene

Purpose: the Phaser scene of the world view: base layers, zones, placeholder avatars and camera follow. The scene reads state and never writes it.

## Files

| File | What it does |
|---|---|
| `world-scene.ts` | The one scene: builds the layers, zone overlay and avatars, follows the viewer's avatar with the camera, updates each frame |
| `tile-layers.ts` | Adds the base layers (floor, shadows, walls) as `TilemapGPULayer`s; loads tilesets; builds the flat fallback tileset |
| `avatar-placeholders.ts` | One placeholder per avatar: a box whose bottom middle is the foot point, a facing dot and a name |
| `zone-overlay.ts` | Zone tint and outline (floor level) and zone labels (indicators, constant on-screen size) |
| `depth.ts` | Depth values of each layer group and `worldDepth(x, y)` |

## Depth (`spec/12-world.md` §5)

| Group | Depth |
|---|---|
| floor | 0 |
| floor decor | 1 |
| shadows | 2 |
| walls | 3 |
| y-sorted world objects | `1000 + y`, ties broken by `x / 100000` |
| indicators (names, bubbles, lock icons) | 200000 and above, constant on-screen size |

## Non-obvious rules

- Phaser 4.2.1 bug: the `TilemapGPULayer` submitter applies the layer's own position twice, so a non-zero position lands at 2x. Each base layer therefore sits at (0, 0) inside a container that carries the map origin. The container offset goes through the normal parent matrix, so this stays correct if Phaser fixes the bug.
- Tilesets: the baked sheets have 1 px extruded borders (see `src/maps/README.md`). A missing file only fires `loaderror`, and the flat-colour tileset built in code takes over. `addBaseLayers` returns true only when every layer used a baked tileset.
- Camera follow uses whole-pixel scroll: `startFollow(avatar, true)` (`spec/12-world.md` §3.1). The camera centres the target at half the viewport size, so an odd width or height would leave the scroll on a half pixel. `TilemapGPULayer` does not round its quads, so tile rows would show 1 px breaks while the camera moves. The follow offset removes the half pixel.
- Placeholder avatars are temporary: they are replaced when layered sprites exist, which is the third step of the world-view plan in `spec/_decisions.md` (02/12/2026).
- Zone labels show the text `· đã khoá` ("locked") when a zone is locked. This is end-user UI text and stays in Vietnamese.
- Zone overlay redraws only when the live zone state changed, and re-places the labels for the current zoom.

## Testing

`test/scene/depth.test.ts` covers the depth values, `worldDepth` ordering and the rule that a lower foot is drawn over a higher one. The scene itself is verified by hand in a browser.
