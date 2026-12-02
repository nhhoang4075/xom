# scene

Purpose: the Phaser scene of the world view: base layers, item sprites with shadows and doors, collision debug overlay, zones, placeholder avatars and camera follow. The scene reads state and never writes it.

## Files

| File | What it does |
|---|---|
| `world-scene.ts` | The one scene: builds the layers, items, zone overlay and avatars, follows the viewer's avatar with the camera, updates doors and overlay each frame |
| `tile-layers.ts` | Adds the base layers (floor, shadows, walls) as `TilemapGPULayer`s; loads tilesets; builds the flat fallback tileset |
| `item-sprites.ts` | `loadItemSheets` queues the baked item sheets; `ItemSprites` adds one image per item at its depth, one shadow per item that has one, and switches door frames in `update(doors)` |
| `shadow-texture.ts` | Builds the shared soft ellipse shadow texture on a canvas (once per game) |
| `collision-overlay.ts` | `CollisionOverlay`: debug drawing of obstacles, door triggers and avatar foot boxes from `@xom/core` collision data |
| `avatar-placeholders.ts` | One placeholder per avatar: a box whose bottom middle is the foot point, a facing dot and a name |
| `zone-overlay.ts` | Zone tint and outline (floor level) and zone labels (indicators, constant on-screen size) |
| `depth.ts` | `DEPTH` values of each layer group, `worldDepth(x, y, layer)` and `itemDepth(item)` |

## Depth (`spec/12-world.md` §5)

| Group | Depth |
|---|---|
| floor | 0 |
| floor decor | 1 |
| shadows | 2 |
| walls | 3 |
| wall-hung items (wall decor) | 4, not sorted by y |
| y-sorted world (items, later avatars) | `1000 + y`, ties broken by `x / 100000` |
| collision debug overlay | 150000 (foot boxes 150001), above the sorted world, below the indicators |
| indicators (names, bubbles, lock icons) | 200000 and above, constant on-screen size |

The `over` layer (100000) and the occluded-avatar shadow (100001) are not built yet; they belong to the last step of the world-view plan.

## Non-obvious rules

- Phaser 4.2.1 bug: the `TilemapGPULayer` submitter applies the layer's own position twice, so a non-zero position lands at 2x. Each base layer therefore sits at (0, 0) inside a container that carries the map origin. The container offset goes through the normal parent matrix, so this stays correct if Phaser fixes the bug.
- Tilesets: the baked sheets have 1 px extruded borders (see `src/maps/README.md`). A missing file only fires `loaderror`, and the flat-colour tileset built in code takes over. `addBaseLayers` returns true only when every layer used a baked tileset.
- Camera follow uses whole-pixel scroll: `startFollow(avatar, true)` (`spec/12-world.md` §3.1). The camera centres the target at half the viewport size, so an odd width or height would leave the scroll on a half pixel. `TilemapGPULayer` does not round its quads, so tile rows would show 1 px breaks while the camera moves. The follow offset removes the half pixel.
- Item depth uses the sort line `y = anchor y - sortY` of the render data (`itemDepth`). A multi-row item without `sortY` sorts by the bottom row of its footprint. Items that sit on another item (layer above 0, such as a lamp on a desk) take the sort line of the item they overlap at build time and add `layer * 0.1` to the depth, so they never fall behind their carrier.
- Item images use origin `(0, 1)` at the anchor, which is the bottom-left of the footprint. Item sheets are loaded with `load.spritesheet`; the frame is the state column (0 = default, 1 = open for doors).
- Shadows: one `shadow-texture.ts` ellipse per item with a collider and floor placement, sized from the collider width (height one sixth of the width, 5 to 12 px) and centred just above the collider bottom. It uses linear filtering on purpose, because the game is `pixelArt` and a nearest-neighbour gradient would show bands.
- Doors: `DoorStates` follows the avatar foot points each frame with the core `syncDoors`, and `ItemSprites.update` switches the frame only when a door changed. The change is instant, with no opening animation. If the render data lists no door for a key, the sprite stays on the default frame.
- Missing item sheets: `ItemSprites` skips an item and its shadow when its texture did not load, counts them in `missing`, and the scene logs one `console.info` line telling to run `bun run assets:build`. Tilesets use the flat fallback instead.
- Collision overlay: hidden and not drawn until switched on. It redraws the static shapes only when the door signature changes and redraws the foot boxes every frame. Colours: red blocking obstacle (only those active in the current door state), green door trigger, cyan avatar foot box (`map.hitbox`).
- Placeholder avatars are temporary: they are replaced when layered sprites exist, which is the third step of the world-view plan in `spec/_decisions.md` (02/12/2026).
- Zone labels show the text `· đã khoá` ("locked") when a zone is locked. This is end-user UI text and stays in Vietnamese.
- Zone overlay redraws only when the live zone state changed, and re-places the labels for the current zoom.

## Testing

`test/scene/depth.test.ts` covers the depth values, `worldDepth` ordering, the tie-break by x, `itemDepth` for sorted, wall-hung and layered items, and the rule that a lower foot is drawn over a higher one. The scene, shadows, door frames and overlay need WebGL and are verified by hand in a browser.
