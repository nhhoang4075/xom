# scene

Purpose: the Phaser scene of the world view: base layers, item sprites with shadows and doors, collision debug overlay, zones, layered avatars with names and chat bubbles, and camera follow. The scene reads state and never writes it.

## Files

| File | What it does |
|---|---|
| `world-scene.ts` | The one scene: builds the layers, items, zone overlay and avatars, follows the viewer's avatar with the camera, updates doors and overlay each frame |
| `tile-layers.ts` | Adds the base layers (floor, shadows, walls) as `TilemapGPULayer`s; loads tilesets; builds the flat fallback tileset |
| `item-sprites.ts` | `loadItemSheets` queues the baked item sheets; `ItemSprites` adds one image per item at its depth, one shadow per item that has one, and in `update(doors)` plays the door frames with `DoorAnimation` |
| `shadow-texture.ts` | Builds the shared soft ellipse shadow texture on a canvas (once per game) |
| `collision-overlay.ts` | `CollisionOverlay`: debug drawing of obstacles, door triggers, locked area bounds and gate tiles, zone outlines and avatar foot boxes from `@xom/core` collision data |
| `avatar-sprites.ts` | `AvatarSprites`: one sprite per avatar (feet at the origin), its shadow, the far-zoom dot, texture and animation choice, own-avatar camera target |
| `avatar-labels.ts` | `AvatarLabel`: name under the feet and chat bubble above the head, created when shown and destroyed when hidden |
| `look-textures.ts` | Phaser side of the look cache: `publishLookTexture` (sprite sheet plus 13 animations), `retireLookTexture`, canvas factory, sheet fetch |
| `dot-texture.ts` | The shared white dot texture of the far zoom level (tinted by presence) |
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
| y-sorted world (items and avatars) | `1000 + y`, ties broken by `x / 100000` |
| collision debug overlay | 150000 (foot boxes 150001), above the sorted world, below the indicators |
| indicators (names, bubbles, lock icons) | 200000 and above, constant on-screen size: name 200000, own name 200001, bubble 200002, own bubble 200003 (`indicatorDepth`) |

The `over` layer (100000) and the occluded-avatar shadow (100001) are not built yet; they belong to the last step of the world-view plan.

## Non-obvious rules

- Phaser 4.2.1 bug: the `TilemapGPULayer` submitter applies the layer's own position twice, so a non-zero position lands at 2x. Each base layer therefore sits at (0, 0) inside a container that carries the map origin. The container offset goes through the normal parent matrix, so this stays correct if Phaser fixes the bug.
- Tilesets: the baked sheets have 1 px extruded borders (see `src/maps/README.md`). A missing file only fires `loaderror`, and the flat-colour tileset built in code takes over. `addBaseLayers` returns true only when every layer used a baked tileset.
- Camera follow uses whole-pixel scroll: `startFollow(avatar, true)` (`spec/12-world.md` §3.1). The camera centres the target at half the viewport size, so an odd width or height would leave the scroll on a half pixel. `TilemapGPULayer` does not round its quads, so tile rows would show 1 px breaks while the camera moves. The follow offset removes the half pixel.
- Item depth uses the sort line `y = anchor y - sortY` of the render data (`itemDepth`). A multi-row item without `sortY` sorts by the bottom row of its footprint. Items that sit on another item (layer above 0, such as a lamp on a desk) take the sort line of the item they overlap at build time and add `layer * 0.1` to the depth, so they never fall behind their carrier.
- Item images use origin `(0, 1)` at the anchor, which is the bottom-left of the footprint. Item sheets are loaded with `load.spritesheet`; the frame is the state column. A door kind with `doorFrames` has one column per animation frame (0 = closed, last = open); a door kind without it keeps two columns (0 = default, 1 = open).
- Shadows: one `shadow-texture.ts` ellipse per item with a collider and floor placement, sized from the collider width (height one sixth of the width, 5 to 12 px) and centred just above the collider bottom. It uses linear filtering on purpose, because the game is `pixelArt` and a nearest-neighbour gradient would show bands.
- Doors: `DoorStates` follows the avatar foot points each frame with the core `syncDoors`, and `ItemSprites.update` reads the open state of each door and plays its frames with `DoorAnimation` at 12 frames per second, forward to the open frame and back to frame 0, using `scene.time.now` as the clock. The sprite frame is set only when it changes. The animation is drawing only: colliders follow `DoorStates` at once. A door kind without `doorFrames` would still switch between its two frames instantly; every team_office door kind has it. If the render data lists no door for a key, the sprite stays on the default frame. The view is not given the reduced-motion preference of the app (`createWorldView` has no such option), so the animation always plays.
- Missing item sheets: `ItemSprites` skips an item and its shadow when its texture did not load, counts them in `missing`, and the scene logs one `console.info` line telling to run `bun run assets:build`. Tilesets use the flat fallback instead.
- Collision overlay: hidden and not drawn until switched on. It redraws the static shapes only when the door signature changes and redraws the foot boxes every frame. Colours: red blocking obstacle (only those active in the current door state), green door trigger, cyan avatar foot box (`map.hitbox`), orange locked area bounds (gate tiles stronger), purple zone outline. Areas and zones come from the static map data, so a live unlock is not reflected.
- Avatars (`spec/13-avatar.md` §1, §8): one `Sprite` per avatar with origin (0.5, 1), placed on the rounded foot point, depth `worldDepth(x, y)`. The texture is the baked sheet of its look, or the grey default while that waits. The animation is `<lookKey>:<idle|walk>-<dir>`, chosen from `walking` and `dir`. `sit` and `wave` are registered for every look but not played: no data says an avatar sits on a seat or waves.
- `publishLookTexture` calls `textures.addSpriteSheet` with a canvas. Phaser 4.2.1 types allow only an image there, but its `TextureSource` accepts a canvas at run time, so the call is cast in this one place.
- Every avatar also has a soft ellipse shadow (24 x 8 px, 1 px above the feet) at the shadow depth (`spec/12` §2.2, §5). The size is a choice of this code.
- At far zoom the sprite and the shadow are hidden and one 8 px screen dot is drawn, tinted by presence (`WorldColors.presence`); the own avatar has a white ring. The camera uses zoom 1 or 0.75 today, so this path starts to matter with the zoom presets of step 4.
- The look cache runs once per frame at the end of `AvatarSprites.update`: at most 2 bakes, then the 60 s texture expiry. A texture is acquired when a sprite shows it and released when the sprite changes look or the avatar leaves.
- Missing avatar sheets print one `console.info` line per file and the avatar stays grey. `bun run assets:build` lists the catalog files that have no source art.
- The bubble is a white rounded box (radius 10), at most 2 lines at `near`, 1 line at `mid`, none at `far`, 4 s (`src/avatar/README.md`). It is hidden and destroyed when it ends, not only made invisible.
- Zone labels show the text `· đã khoá` ("locked") when a zone is locked. This is end-user UI text and stays in Vietnamese.
- Zone overlay redraws only when the live zone state changed, and re-places the labels for the current zoom.

## Testing

`test/scene/depth.test.ts` covers the depth values, `worldDepth` ordering, the tie-break by x, `itemDepth` for sorted, wall-hung and layered items, the rule that a lower foot is drawn over a higher one, and the indicator depths of names and bubbles. The scene, shadows, door frames, avatar sprites, labels and overlay need WebGL and are verified by hand in a browser.
