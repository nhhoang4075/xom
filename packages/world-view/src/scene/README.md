# scene

Purpose: the Phaser scene of the world view: floor and over layers, y-sorted wall tiles, item sprites with shadows and doors, collision debug overlay, zones, layered avatars with names and chat bubbles, the occlusion copy, zoom by preset and camera follow. The scene reads state and never writes it.

## Files

| File | What it does |
|---|---|
| `world-scene.ts` | The one scene: builds the layers, walls, items, zone overlay and avatars, follows the viewer's avatar with the camera, zooms by preset (wheel, pinch), updates doors, overlay and the occlusion copy each frame |
| `tile-layers.ts` | Loads the tilesets; adds the floor and shadows layers as `TilemapGPULayer`s and the optional `over` layer as a `TilemapLayer`; builds the flat fallback tileset (`ensureTileset`) |
| `wall-sprites.ts` | `WallSprites`: one image per wall tile, cut from the walls tileset, at depth `1000 + sort line` |
| `occlusion-ghosts.ts` | `OcclusionGhosts`: up to 3 tinted copies of avatars whose body meets the `over` layer, at depth 100001 |
| `reduced-walk-animations.ts` | `publishReducedWalk` and `retireReducedWalk`: the 2-frame walk animations used at `mid` zoom, per look texture |
| `item-sprites.ts` | `loadItemSheets` queues the baked item sheets; `ItemSprites` adds one image per item at its depth, one shadow per item that has one, and in `update(doors)` plays the door frames with `DoorAnimation` |
| `space-item-art.ts` | Art of the SpaceItems drawn from realtime state (own art in `art/`, exported as `@xom/world-view/space-items` so the shop shows the same pictures): frame size in art px, state columns, direction rows, lift, depth group and shadow. Wall items hang on the wall face above their footprint; the projector sheet also holds the small unit on the footprint row. The floor lamp shows its lit column. `onFurniture` is the built-in radio on its table |
| `space-item-sprites.ts` | `SpaceItemSprites`: one image (and shadow) per item of `WorldViewSource.spaceItems()`, added and removed as the list changes |
| `shadow-texture.ts` | Builds the shared soft ellipse shadow texture on a canvas (once per game) |
| `collision-overlay.ts` | `CollisionOverlay`: debug drawing of obstacles, door triggers, locked area bounds and gate tiles, zone outlines and avatar foot boxes from `@xom/core` collision data; around your own character, the media range in yellow (in the lobby a circle centred on the body, compared with the body centre of the other person, that connects below 3 tiles and a faint one that drops above 3.6; inside a room, the whole room) |
| `avatar-sprites.ts` | `AvatarSprites`: one sprite per avatar (feet at the origin), its shadow, the far-zoom dot, texture and animation choice, own-avatar camera target, and the emote above the head as a Fluent image (`emoteFrame`; reduced motion read once from `matchMedia`) |
| `emote-textures.ts` | `loadEmoteArt` preloads the six emote images (`emote-<key>` textures, URLs from `WorldViewOptions.emoteImageUrl`); `smoothEmoteTextures` sets linear filtering for the downscale |
| `avatar-labels.ts` | `AvatarLabel`: name tag and chat bubble above the head, both DOM via `name-tags.ts` |
| `name-tags.ts` | `NameTags`: DOM layer over the canvas holding the character names (with the focusing headphones) and chat bubbles, placed from the camera after each render |
| `look-textures.ts` | Phaser side of the look cache: `publishLookTexture` (sprite sheet plus 13 animations), `retireLookTexture`, canvas factory, sheet fetch |
| `dot-texture.ts` | The shared white dot texture of the far zoom level (tinted by presence) |
| `path-overlay.ts` | `PathOverlay`: faint dots (own-avatar colour, alpha 0.5, shadow depth) along `WorldViewSource.path()`, and a marker at its end (where the walk will stop): four corners that close in when the destination changes, then pulse slowly; still under reduced motion |
| `zone-overlay.ts` | Locked area tint only (floor level). Zones are not drawn: no tint, outline or name on the map |
| `event-signs.ts` | `EventSigns`: the sign of each zone whose `eventTitle` is set (F-CAL-05), one canvas texture per zone at depth 200000, scaled `1 / zoom`. Drawn at 1:1 with an even width so the text stays on whole pixels. Rules in `src/zone/` |
| `depth.ts` | `DEPTH` values of each layer group, `worldDepth(x, y, layer, elevation)` and `itemDepth(item)`. A draw band adds `ELEVATION_DEPTH_STEP` (10000) per level; bands up to 8 stay below `over`. `floorDepth(y, elevation, band)` places marks lying on a floor (shadows, path dots, destination marker): on the ground at the shadow depth, on a raised floor just above the tile row they lie on |
| `draw-band.ts` | `drawBandOf(map)`: the band of a point at an elevation. Non-zero only where the floor has walkable room under it (a bridge); on a solid platform front and back follow `y` (spec/12 §3.2) |

## Depth (`spec/12-world.md` §5)

| Group | Depth |
|---|---|
| floor | 0 |
| floor decor | 1 |
| shadows | 2 |
| y-sorted world (wall tiles, items and avatars) | `1000 + y`, ties broken by `x / 100000`; a wall tile uses its sort line and the tile's left x, plus `WALL_TIE_BUMP` (0.05) so a wall wins a tie against an avatar or item on the same line |
| wall-hung items (wall decor) | `1000 + sort line of the wall they hang on + 0.5` (`WALL_DECOR_LIFT`), so they sit over their wall and under anything standing south of it |
| over layer (lintels, roofs, canopies) | 100000 |
| occlusion copy of an avatar | 100001 |
| collision debug overlay | 150000 (foot boxes 150001), above the sorted world, below the indicators |
| indicators (names, bubbles, lock icons) | 200000 and above, constant on-screen size: name 200000, own name 200001, bubble 200002, own bubble 200003 (`indicatorDepth`) |

The walls row of `spec/12-world.md` §5 (fixed depth 3) predates the decision of 30/11/2026 that each wall cell is an item sorted by its `sortY` (§4.3a); the code follows the decision. Wall-hung items were at fixed depth 4 above the walls; under y-sorted walls they would be hidden, so they keep the order "over their wall" by taking the wall's line.

## Non-obvious rules

- Phaser 4.2.1 bug: the `TilemapGPULayer` submitter applies the layer's own position twice, so a non-zero position lands at 2x. Each base layer therefore sits at (0, 0) inside a container that carries the map origin. The container offset goes through the normal parent matrix, so this stays correct if Phaser fixes the bug.
- Tilesets: the baked sheets have 1 px extruded borders (see `src/maps/README.md`). A missing file only fires `loaderror`, and the flat-colour tileset built in code takes over. `addTileLayers` returns true only when every layer it drew used a baked tileset; `WallSprites.baked` says the same for the walls.
- Walls: the walls tileset is cut into frames (`tileFramePosition`) and each non-empty tile of `map.walls` becomes an image at `(tx * 32, ty * 32)` with depth `wallTileDepth(tx, sortY)`. There are about 470 such images in team_office. They are images and not a tile layer because a tile layer has one depth, and a wall face must be able to hide an avatar standing north of it while an avatar south of it is drawn over the wall.
- Over layer: a `TilemapLayer` (not GPU, `spec/12-world.md` §4.2) at depth 100000 inside the same offset container as the floor; created only when `map.over` exists. team_office has no over data yet, so nothing is drawn there.
- Occlusion copy: every frame `OcclusionGhosts.update` gets the followed avatar's sprite (the own avatar), asks `occludedAvatars` (pure, `src/avatar/occlusion.ts`) whether its body box meets a non-empty `over` tile, and shows a copy of the sprite with `setTint(0xc7d4ff).setTintMode(Phaser.TintModes.FILL)`, alpha 0.35, depth 100001. It is not drawn at `far` zoom, where the avatar is a dot.
- Zoom: `ZoomState` (pure, `src/camera/`) holds the choice; the wheel (`POINTER_WHEEL`) and a two-finger pinch (`pointer1` and `pointer2`) step one preset. The zoom is re-applied on resize, so a chosen preset survives a window resize.
- Tap: a primary-button or touch press released within 8 screen px, with no second finger and no drag in between (`TapTracker`), calls `onTap` with the world point under it (`getWorldPoint`, correct at every zoom). HUD cards sit above the canvas, so a press on them never reaches the scene.
- Hover: at `far` zoom the scene passes the pointer's world position to `AvatarSprites.update`; the name of the avatar dot under it is shown. A touch pointer counts only while the finger is down.
- Camera follow uses whole-pixel scroll: `startFollow(avatar, true)` (`spec/12-world.md` §3.1). The camera centres the target at half the viewport size, so an odd width or height would leave the scroll on a half pixel. `TilemapGPULayer` does not round its quads, so tile rows would show 1 px breaks while the camera moves. The follow offset removes the half pixel.
- Item depth uses the sort line `y = anchor y - sortY` of the render data (`itemDepth`). A multi-row item without `sortY` sorts by the bottom row of its footprint. Items that sit on another item (layer above 0, such as a lamp on a desk) take the sort line of the item they overlap at build time and add `layer * 0.1` to the depth, so they never fall behind their carrier.
- Item images use origin `(0, 1)` at the anchor, which is the bottom-left of the footprint. Item sheets are loaded with `load.spritesheet`; the frame is the state column. A door kind with `doorFrames` has one column per animation frame (0 = closed, last = open); a door kind without it keeps two columns (0 = default, 1 = open).
- Shadows: one `shadow-texture.ts` ellipse per item with a collider and floor placement, sized from the collider width (height one sixth of the width, 5 to 12 px) and centred just above the collider bottom. It uses linear filtering on purpose, because the game is `pixelArt` and a nearest-neighbour gradient would show bands.
- Doors: `DoorStates` reads `WorldViewSource.doorOpen` each frame (the door state of the host's simulation, gates included), and `ItemSprites.update` reads the open state of each door and plays its frames with `DoorAnimation` at 12 frames per second, forward to the open frame and back to frame 0, using `scene.time.now` as the clock. The sprite frame is set only when it changes. The animation is drawing only: colliders follow `DoorStates` at once. A door kind without `doorFrames` would still switch between its two frames instantly; every team_office door kind has it. If the render data lists no door for a key, the sprite stays on the default frame. The view is not given the reduced-motion preference of the app (`createWorldView` has no such option), so the animation always plays.
- Missing item sheets: `ItemSprites` skips an item and its shadow when its texture did not load, counts them in `missing`, and the scene logs one `console.info` line telling to run `bun run assets:build`. Tilesets use the flat fallback instead.
- Collision overlay: hidden and not drawn until switched on. It redraws the static shapes only when the door signature changes and redraws the foot boxes every frame. Colours: red blocking obstacle (only those that `obstacleBlocks` of `@xom/core/sim` says block in the current door state), green door trigger or press-item interact area, cyan avatar foot box (`map.hitbox`), orange locked area bounds (gate tiles stronger), purple zone outline. Areas and zones come from the static map data, so a live unlock is not reflected.
- Avatars (`spec/13-avatar.md` §1, §8): one `Sprite` per avatar with origin (0.5, 1), placed on the rounded foot point, depth `worldDepth(x, y, 0, elevation)`, with no visual lift. The texture is the baked sheet of its look, or the grey default while that waits. The animation is `<lookKey>:<idle|walk>-<dir>`, chosen from `walking`, `dir` and the zoom level (`avatarAnimationKey`): at `mid` a walking avatar plays `<lookKey>:walk-mid-<dir>`, the 2-frame walk registered next to the look texture.
- `publishLookTexture` calls `textures.addSpriteSheet` with a canvas. Phaser 4.2.1 types allow only an image there, but its `TextureSource` accepts a canvas at run time, so the call is cast in this one place.
- Every avatar also has a soft ellipse shadow (24 x 8 px, 1 px above the feet) at the shadow depth (`spec/12` §2.2, §5). The size is a choice of this code.
- At far zoom the sprite and the shadow are hidden and one 8 px screen dot is drawn, tinted by presence (`WorldColors.presence`); the own avatar has a white ring. The far level is reached at zoom 0.375 and 0.25 (and at a fit-to-map zoom under 0.5).
- The look cache runs once per frame at the end of `AvatarSprites.update`: at most 2 bakes, then the 60 s texture expiry. A texture is acquired when a sprite shows it and released when the sprite changes look or the avatar leaves.
- Missing avatar sheets print one `console.info` line per file and the avatar stays grey. `bun run assets:build` lists the catalog files that have no source art.
- The bubble is a white rounded box (radius 10), at most 2 lines at `near`, 1 line at `mid`, none at `far`, 4 s (`src/avatar/README.md`). It is hidden and destroyed when it ends, not only made invisible.
- Zone labels show the text `· đã khoá` ("locked") when a zone is locked. This is end-user UI text and stays in Vietnamese.
- Zone overlay redraws only when the live zone state changed, and re-places the labels for the current zoom.

## Testing

`test/scene/depth.test.ts` covers the depth values (including 100000 and 100001), `worldDepth` ordering, the tie-break by x, wall tile depth, `itemDepth` for sorted, wall-hung and layered items, the rule that a lower foot is drawn over a higher one, the elevation band, and the indicator depths of names and bubbles. The scene, wall sprites, shadows, door frames, avatar sprites, labels, the occlusion copy and the overlay need WebGL and are verified by hand in a browser.
