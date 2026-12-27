# src

Purpose: the public entry of `@xom/world-view` and the boot of the Phaser game for one map.

## Files

| File | What it does |
|---|---|
| `index.ts` | Public exports: `createWorldView`, `flatRenderMap`, `renderMapFor`, and the types of the render map and the scene input |
| `create-world-view.ts` | Starts the Phaser game inside a parent element and returns the `WorldView` handle (`canvas`, `setCollisionDebug`, `destroy`) |
| `scene-input.ts` | Types the scene reads each frame: `AvatarSnapshot`, `AvatarBubble`, `ZoneSnapshot`, `WorldColors`, `MapDisplaySettings`, `WorldViewSource` (avatars, zones, `doorOpen(doorKey)`, the door state the host decides, and `display()`, the account display settings) |

Subfolders: `avatar/` (name, bubble, walk, hover and occlusion rules), `camera/` (zoom presets and rules), `items/` (item geometry and door rules), `look/` (layered avatar bake), `maps/` (render data), `scene/` (Phaser scene), `emote/` (emote picture registry and frame rules), `zone/` (event sign rules).

## Non-obvious rules

- WebGL is required (`spec/_decisions.md`: the base layers use `TilemapGPULayer`).
- The game uses `pixelArt: true` and `roundPixels: true`. Phaser 4 turns `roundPixels` off by default, so it is set here (`spec/12-world.md` §3.1). The camera follows the own avatar with `startFollow(avatar, true)` (whole-pixel scroll).
- Mouse wheel and pinch change the zoom by one preset (`src/camera/README.md`). The caller does not set the zoom.
- `WorldViewSource` is read-only. It is implemented by the web app over its `WorldModel`. Avatar positions are foot midpoints in world px, already interpolated for `now`, on the same clock as the model (`performance.now()`).
- The caller adds `role`, `tabindex` and a label to the canvas. The factory does not.
- Phaser calls `preventDefault()` on mousedown, so the canvas would not take DOM focus on click. Keyboard movement only works while the map has focus (`spec/10-ui.md` §7.1), so the canvas is focused explicitly on pointer down.
- `assetsUrl` defaults to empty, which loads from `/world/...` (dev, `apps/web/public/world/`). A base such as `https://cdn.example.test` loads from `https://cdn.example.test/world/...`. Every URL is built by `worldAssetUrl(path, assetsUrl)` in `assets/asset-url.ts`; `parseAssetsUrl(raw)` validates the env value (https, or http on localhost; trailing slash removed; no query or fragment) and throws otherwise. The tilesets are at `world/team_office-floor.png` and the other sheets next to it; item sheets are at `world/team_office/items/<item-key-kebab>.png`. Phaser loads them with `load.crossOrigin = "anonymous"`, and avatar sheets use `fetch` (CORS by default), so the bucket needs the CORS rule in `scripts/README.md`.
- `collision` defaults to the `@xom/core` data of the map template (`collisionMapFor`). The overlay and the door states read it; nothing in the view writes it.
- The collision overlay is off by default. Backquote toggles it while the canvas has focus (`COLLISION_DEBUG_KEY_CODE`), only when the caller passes `collisionDebugKey: true` (the web does so outside production); `collisionDebug: true` or `setCollisionDebug(true)` turns it on from the caller.
- `AvatarSnapshot` carries what the avatar drawing needs and nothing else: `look` (body, outfit and hair), `walking`, `dir`, `presence`, `activity`, `zoneId` and `bubble` (`text` and the arrival time `at` on the same clock as `now`). The view never reads the network.
- Avatar sheets are fetched lazily from `world/avatars/<layer>/<layer>-XX-YY.png` under `assetsUrl` when a look first appears. A missing file is not an error: the avatar stays grey.
- `scene-input.ts` contains only types, so importing it adds nothing at runtime.

## Testing

No tests live directly in this folder. The pure modules are tested in `test/`. `create-world-view.ts` needs a browser with WebGL and is verified by hand.
