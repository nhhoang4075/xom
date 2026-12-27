# 12 · World: style, tiles, Tiled conventions, space templates

> Scope: everything drawn inside the Phaser canvas (map, items, on-map indicators). The React UI on top of the canvas belongs to `10-ui.md`; characters belong to `13-avatar.md`.
> Naming follows `00-glossary.md`. Figures marked "(proposed)" are sensible defaults, to be adjusted after the first map is drawn.
> Interactive preview: `design/world-preview.html` (opens directly in the browser, no network needed).
> **Status (04/11/2026):** this world spec was written when there were no real assets yet, so it is a draft, not the truth. Wherever it diverges from the real assets and data, see `_decisions.md` (sections "Status of the world spec" and "World collision and interaction areas"), which record what has changed.

## 1. Art direction: options and recommendation

### 1.1 Constraints

| Constraint | Source | Consequence for art |
|---|---|---|
| 3/4 view (top-down oblique), orthogonal grid | `_decisions.md` | Items have a top face + front face; not isometric |
| `TilemapGPULayer` is orthogonal only, **one tileset per layer** | `docs/stack/phaser-tiled.html` | Group tiles by purpose into few large tilesets |
| 1 tile = 32 px in world coordinates | glossary §1 | Server and Tiled coordinates are always counted in 32 |
| 3 zoom levels: near ≥ 24 px/tile, mid 16–24, overview < 16 | `_decisions.md`, `ZOOM_LEVELS` | Art must be readable at 24 px/tile and withstand downscaling |
| 60 FPS with 50 avatars on a mid-range laptop | PRD v1 | Pre-composite character textures, few draw calls |
| A team of 5, nobody a professional artist | PRD v1 | Must have ready-made assets; the self-drawn part must be small and easy |
| Modern minimal UI (cap.so reference) | `_decisions.md` | The world needs a soft, non-glaring tone so the UI stands out on top |

### 1.2 Three options

| | A. LimeZu pixel art (Modern Interiors + Exteriors) | B. LPC pixel art (Liberated Pixel Cup) | C. Self-made flat (vector) drawing |
|---|---|---|---|
| Style | Modern pixel art, 3/4, office, home, school, café interiors | 3/4 ~60° pixel art, fantasy/medieval theme | Flat, rounded shapes, like new Gather / web illustration |
| Size | Versions at 16, 32, 48 px/tile; characters 1×2 tiles (16×32, 32×64) | 32 px tiles; characters in a 64×64 frame | Free choice |
| Layered characters | Has a Character Generator (paid version); need to check for separate layer files when buying | Very strong: Universal LPC Generator, hundreds of layers, all 4 directions | Everything must be drawn by hand |
| Modern items (desks, projectors, whiteboards, filing cabinets) | Plenty, right for Xóm's context | Few, must be self-drawn | Self-drawn |
| License | Full version: commercial and non-commercial use, **modification allowed**, **reselling or distributing the assets forbidden**, **credit to LimeZu required**. Minimum price 1.5 USD (Interiors), 2.5 USD on sale (Exteriors) | Mix of CC-BY-SA 3.0/4.0, GPL 3, CC-BY, OGA-BY, CC0 depending on the layer. Must credit **every** author (CREDITS.csv file); the CC-BY-SA/GPL parts force derivative works to use the same license | The team's own, free |
| License risk | A public repo must not contain the original files (that is "distribution") | Share-alike license spreads to art the team modifies; long credit list; hard to use if the code is closed later | None |
| Fits a minimal UI | Fair; needs slight desaturation (section 2.3) | Poor: earthy, classic tones | Fits very well |
| Overview zoom | Scaled-down pixel art shimmers slightly at odd zooms; accepted because at overview avatars become dots | Same as A | Smooth at every zoom (drawn at high resolution) |
| The team drawing extras | Easy: draw at 16 px/tile with Aseprite/LibreSprite, imitating the existing palette | Moderately easy (64×64 frames have more detail) | Hard: needs someone with drawing skill, keeping strokes consistent is hard |
| Effort to demo | Low | Medium (modern items missing) | Highest |

### 1.3 Recommendation (proposed): option A, pixel art "drawn at 16, displayed at 32"

- **Pixel art**, drawn at **16 px/tile**, exported upscaled ×2 (nearest) to **32 px/tile** for Phaser. World coordinates keep 32 px/tile as in the glossary.
  - The team draws 4 times fewer pixels, matching LimeZu's 16 px version; the build upscales ×2 so every asset has the same "pixel size" (2×2 screen px at zoom 1).
  - Use LimeZu's 32×32 version directly if it is a ×2 of the 16 version (check when buying); if it is a redraw, pick **one** version and stay consistent.
- **Tilesets and items**: LimeZu Modern Interiors + Modern Exteriors (buy the full version, everyone who needs to modify assets has access to a private store).
- **Characters**: use the layer set of LimeZu's Character Generator as modified in Sprite Lab: three layers `body`, `outfit`, `hair`, 4 directions, pre-coloured (`13-avatar.md`, 16×32 art frame); the team draws missing layers itself with the same layout. Do not mix LPC on the same screen (different proportions and resolution).
- Kenney (CC0) is used for **in-world UI icons** (padlock, speaker, video camera) if needed, credit not required.
- Reasons to choose A over C: modern items available right away, cheap, the team can draw extras, correct 3/4 angle. Reasons not to choose B: fantasy theme, share-alike license spreading to the parts the team modifies.

**License conditions that must be kept (A)**:

| Item | How |
|---|---|
| Do not distribute original assets | Original LimeZu files and composed tilesets live in `assets-private/` (gitignored) or a private repo; the build pushes to R2. Do **not** commit them to a public repo |
| Credit | A "Ghi công" (Credits) page in the app (path decided by `11-screens.md`) and `ASSETS-CREDITS.md` at the repo root: "Tileset và nhân vật: LimeZu (https://limezu.itch.io/)" (Tileset and characters) |
| Modifying assets | Allowed. Assets the team draws based on LimeZu still stay in `assets-private/` |
| Do not sell assets | Xu cannot be bought with real money, so this does not arise |
| Crediting Kenney | Not required; credited anyway for transparency |

Sources read (17/10/2026):
- LimeZu Modern Interiors: https://limezu.itch.io/moderninteriors ("Edit and use the asset in any commercial or non commercial project", not allowed to "Resell or distribute the asset to others", "Credits required"; 16×16, 32×32, 48×48 versions; the full version includes the Character Generator).
- LimeZu Modern Exteriors: https://limezu.itch.io/modernexteriors (same terms, 3 sizes).
- LimeZu says characters are built on a 1×2 tile frame (16×32, 32×64, 48×96): https://itch.io/profile/limezu and comments on the pack page.
- LPC Style Guide: https://lpc.opengameart.org/static/LPC-Style-Guide/build/styleguide.html (32 tiles, ~60° angle, 32×48 characters in a 64 frame, CC-BY-SA 3.0 + GPL 3).
- Universal LPC Spritesheet Character Generator: https://github.com/LiberatedPixelCup/Universal-LPC-Spritesheet-Character-Generator (CC0/CC-BY/CC-BY-SA/OGA-BY/GPL per asset, must credit every author except CC0, CC-BY-SA and GPL force derivatives to the same license).
- Kenney: https://kenney.nl/support (CC0, commercial use, credit not required, do not use the Kenney logo).

## 2. Visual style

### 2.1 View angle and perspective

| Rule | Value |
|---|---|
| Angle | 3/4 from above: the top face and front face are visible; the left/right faces of items are not visible (except round items) |
| Grid | Orthogonal, square tiles of 32 world px (16 art px) |
| Item front face | As tall as the real height relative to the character: table 1 tile; shelves, cabinets 2 tiles tall; large plants 3 tiles; chair 1 tile |
| Footprint | The part touching the floor (occupied tiles). The picture rises above the footprint, does not spill below. **Used only for snapping and item placement rules (§7.3); it is not the collision shape** (see §4.3a) |
| North (top) wall | 1 row of **ledge** (top face of the wall, dark colour) + **2 rows of wall face** (wallpaper/paint) is the default picture; draw taller where needed (events, corridors). **Collision hugs the foot of the wall as drawn**, with no constraint on the number of rows |
| Left/right walls | Only the ledge is visible, 1 tile thick |
| South (bottom) wall | Only a 1-tile ledge is visible; the part rising over the character's head (if any) is drawn in the `over` layer |
| Horizontal partition wall between two rooms | Like the north wall: ledge 1 + face 2, face turned down toward the room below |
| Door in a horizontal wall | **2 tiles** wide (minimum 1), through all 3 rows; the top frame (lintel) in the ledge row, drawn in the `over` layer so a character passing through has the head covered |
| Door in a vertical wall | A 2-tile gap in the ledge |
| Wall-hung items | Whiteboard, calendar, pictures, projector screen, fame board attach to the **north wall face** (the 2 face rows), no floor footprint |

### 2.2 Light, shadow, outline

| Item | Rule |
|---|---|
| Light source | Fixed from the top left. Top face lightest, front face 1 step darker, right edge 1 more step darker |
| Drop shadow | A soft ellipse under the feet of characters and free-standing items, colour `#1d1a24` alpha 22% (proposed). No directional shadows |
| Outline | Tiles and items: the outline is a darker shade of the same patch (no black outline). Characters: near-black outline `#2a2433` to stand out from the background |
| Dynamic light | None in v1. Day/night later (a camera colour filter can be used) |
| Dithering | None or very little |

### 2.3 World palette (proposed)

The world is soft and slightly neutral so the UI (minimal dark/light background) stands out; saturated colour is reserved for indicators (lock, in a meeting, scheduled).

| Role | Suggested colour | Notes |
|---|---|---|
| Wood floor (lobby) | `#c9a77c` / dark `#a8845c` | Warm, low saturation |
| Carpet floor (meeting room) | `#8e9bb5` / `#7a87a1` | Blue grey |
| Tile floor (work room) | `#d9d4cb` / `#c4bdb1` | Cream grey |
| Wall face | `#ece6dc` | Ivory white |
| Wall ledge | `#5b5566` | Dark purple grey |
| Furniture wood | `#9c6b43` / `#7d5232` | |
| Greenery | `#6f9e6a` / `#4f7d55` | Not glaring |
| Lock indicator | `#B04520` (token `lock`, dark `#EE9F80`) | Terracotta, taken from `10-ui.md`; red is reserved for busy, errors, REC |
| In-meeting, scheduled indicator | `#3D53D3` (token `accent`, dark `#7489F1`) | Accent colour of `10-ui.md` |

- If the LimeZu assets look too vivid next to the UI, use the Phaser 4 camera ColorMatrix filter to desaturate ~10% (proposed, measure FPS before enabling).
- Icons and text on the map (names, padlocks, "🎥 4") use the UI font and tokens, **not** pixel art, to read clearly at every zoom.

### 2.4 Level of detail

- 16 px art tiles: at most 3–4 shades per material, no pixel-by-pixel grain detail.
- Functional items (whiteboard, cabinet, calendar, projector) must be recognisable at 24 px/tile: clear shapes, their own accent colour.
- Decoration items may be more detailed because they need not be recognised from afar.

## 3. Sizes, grid, snapping

| Item | Value | Notes |
|---|---|---|
| Tile (world) | 32 × 32 px | glossary |
| Tile (art) | 16 × 16 px, build upscales ×2 nearest | (proposed) |
| Character frame | 32 × 64 world px (16 × 32 art), 1 × 2 tiles | Details in `13-avatar.md` |
| Visible character height | ~54 px (~1.7 tiles), big head (~2.7 heads) | |
| Character collision box | 26 × 14 px at the feet, at the bottom centre of the frame | Project owner changed it from 28 to 26 on 03/12/2026 (previously decided 30/11/2026 after trying with a slider in the prototype: 20 × 12 let the character intrude into item pictures and get cut off sideways; 32 equals the character's exact width. See `_decisions.md` |
| Collision between characters | None: they walk through each other | `_decisions.md` 04/11/2026 |
| Slipping through gaps | If overlapping the edge of an obstacle by at most 6 px, it nudges itself through | Avoids getting stuck on door frames and item corners |
| Avatar position `x, y` | The middle point at the feet (bottom of the frame) | Server, Tiled and Phaser share the convention (proposed; matches `04-realtime.md`) |
| Template map size | 50–80 × 35–50 tiles including every area | Fits the overview on a laptop at ~10–14 px/tile |
| Item snapping | By tile; the bottom-left corner of the footprint is `tx, ty` | |
| Tiled object snapping | Turn on Snap to Grid; zones and doors along tile edges | Polygon zones allowed, vertices on grid intersections |

### 3.1 Zoom and pixel art display

| Level | `ZoomLevel` | px/tile | Camera zoom (preset) |
|---|---|---|---|
| Near | `near` | ≥ 24 | 2 · 1 |
| Mid | `mid` | 16 – < 24 | Not reachable: the camera never zooms out below 1 |
| Overview | `far` | < 16 | Not reachable |

- Phaser config: `pixelArt: true` (nearest filtering), `roundPixels: true` (off by default in Phaser 4). Camera `startFollow(avatar, true)`.
- Mouse wheel/pinch jumps between presets, no continuous zoom. The presets are 2 and 1: whole ratios of the 32 px art, so pixels never get uneven. There is no zoom below 1 and no fit-the-map zoom: below 1 the art drops pixels unevenly, and smoothing it washes out the tile layers. The default is 1 on every screen size. The minimap shows the whole map.
- The tileset build has a 1 px duplicated border (extrude) so no seam lines show on ordinary layers; `TilemapGPULayer` handles it itself.

### 3.2 Elevation and stairs

For stages, bridges, balconies and anything alike. Generic map data, no code per object (`_decisions.md` 08/12/2026).

| Subject | Rule |
|---|---|
| Position | `(x, y, elevation)`. `elevation` is an integer, 0 = ground. Only the server computes it; the client never sends it |
| Several heights | The same map point may be walkable at several elevations: one avatar above, another below |
| Floor and colliders | Each elevation has its own walkable surface and colliders. Ground is walkable as today; a higher elevation is walkable only on its surfaces. A solid platform also blocks the ground under it with a ground collider; a bridge does not |
| Stairs | Data: area, the two elevations it joins, and which end is the upper one. Both sides are closed. It is entered from the lower end at the lower elevation, or from the upper end at the upper elevation. The elevation changes only when the avatar leaves through the other end; turning back keeps the old one. There is no other way up or down |
| Where it is computed | Inside the movement step of `SpaceSim`, shared by the server and client prediction |
| Seeing, hearing, chat, zones | Not affected by elevation: they follow zones and distance as before |
| Using items | Items, doors and press-to-use areas belong to one elevation and work only for avatars on it |
| Click to walk | The path finder searches `(x, y, elevation)`. A click where elevations overlap targets the topmost visible one |
| Drawing | No visual lift of avatars (the art shows the height). The draw order sorts by `y` as in §5. A higher elevation is drawn above a lower one only on a floor with walkable room under it (a bridge); on a solid platform (a stage) elevation does not change the order |

Speaking rights on a stage (F-WLD-13) are separate from elevation.

Implemented (08/12/2026): every rule of the table above, in `packages/core/src/sim` (`elevation.ts`, `movement.ts`, `path/`), the protocol (`04-realtime.md` §3), the client model and the draw order. Not built yet: the drawn stage, bridge and stairs data of the templates and the design tool that exports it.

## 4. Tiled conventions (the contract for map authors)

### 4.1 Files and directories

| Thing | Path (proposed) | Rule |
|---|---|---|
| Source map | `assets-private/maps/<template-kebab>/map.tmj` | `<template-kebab>` = the template key with `_` replaced by `-` (for example `team_office` → `team-office`) |
| Source tileset | `assets-private/tilesets/<name>.tsx` + `<name>.png` | kebab-case names: `floor`, `walls`, `decor`, `construction`, `collision` |
| Exported map | `maps/<template-kebab>/map.json` on R2 (dev: `apps/web/public/maps/…`) | Export As JSON, **Embed tilesets**, layer format CSV (Phaser cannot read compressed) |
| Variants by space level | `maps/<template-kebab>/floor-l2.png`… | Same tile layout as the source tileset |
| Collision data for the server | `maps/<template-kebab>/grid.json` | Generated by `bun run maps:build` from the map JSON (section 4.7) |

For `team_office` only, in v1 the drawing data comes from the `design/` tool instead of Tiled (project owner decided 02/12/2026, see `_decisions.md`): `maps:build` reads `design/world-layout.team_office.compact.json` and `design/collision.team_office.json`, and generates `render.json` for `world-view`.

Minimum Tiled version: 1.10. Do not rely on the object's `type`/`class` field (renamed between versions); everything lives in `name` and custom properties.

### 4.2 Layers and order (bottom to top)

| # | Name | Kind | Phaser | Tileset | Content |
|---|---|---|---|---|---|
| 1 | `floor` | tile | `TilemapGPULayer` | `floor` | Floor, grass, paths |
| 2 | `floor-decor` | tile | `TilemapGPULayer` | `floor` | Rugs, lines, fixed shadows on the floor |
| 3 | `walls` | tile | per-tile images, each tile one depth `1000 + sortY` (§5) | `walls` | Wall ledges and faces, door frames. Tiles have `collides: true` |
| 4 | `wall-decor` | tile | `TilemapLayer` | `decor` | Windows, fixed pictures, power sockets on the **north wall face**; drawn on the same sort line as the wall tile it hangs on, plus 0.5 (§5) |
| 5 | `decor` | object | sprites, y-sorted | `decor` | Pre-drawn free-standing decorations, not SpaceItems (large potted plants, pillars, counters). Tile objects |
| 6 | `items` | object | sprites, y-sorted | (catalog) | The template's built-in SpaceItems (`builtin: true`) |
| 7 | `over` | tile | `TilemapLayer`, high depth | `walls` | Door lintels, south wall ledge, eaves, tree canopies: always drawn **above** characters |
| 8 | `collision` | tile | not drawn | `collision` | Extra blocking tiles (invisible): water edges, thin fences |
| 9 | `zones` | object | not drawn (indicators drawn separately) | — | Objects `zone:<key>`, `door:<key>` |
| 10 | `spawns` | object | not drawn | — | Spawn points |
| 11+ | `area:<key>` | **group** | see 4.6 | — | A progressively unlocked area; contains sub-layers with the same names 1–8 + `meta` |

- A layer name outside this list is reported as an error by `maps:build` (avoids typos).
- **One tileset per layer** for every tile layer (mandatory with GPU layers, kept for ordinary layers too for simplicity). Tilesets are composed by script from several LimeZu sources; at most 4096 × 4096 px.
- Do not draw with tiles anything a character can walk **both in front of and behind** (tables, trees, shelves, cabinets, pillars). Those are objects in `decor` or `items` so they y-sort.

### 4.3 Tile properties

| Property | Type | Set on | Meaning |
|---|---|---|---|
| `collides` | bool | tilesets `walls`, `collision`, `decor` | Tile blocks movement |
| `footprint` | string `"w,h"` | tile objects in `decor` | Number of tiles **occupied when snapping**, counted from the bottom left of the picture (default `1,1`). Only for item placement rules (§7.3), **does not decide collision** (§4.3a) |
| `zoneWall` | bool | tileset `walls` | A zone's door tile; world uses it when the zone is locked (optional, see `door:<key>`) |

### 4.3a Item collision shapes and interaction areas

The pantry table in `team_office` (`item_33`, anchor (160, 1088), elevation 0) keeps its drawing and collider. Its stable map object key is `pantry-table-tennis`. The north press area spans x = 176–240 and y = 952–978; the south area spans x = 176–240 and y = 1062–1088 (world px). E or tapping “Chơi bóng bàn” requests the seat at the same end as the avatar's feet.

Per `_decisions.md` section "World collision and interaction areas" (04/11/2026):

- Collision belongs to the **item (`SpaceItem`)**, not to each picture piece. An item consists of one or more picture pieces (a meeting table can be several pieces) and carries `collider[]` (blocks the way) and `interact[]` (interaction areas, do not block).
- Each shape is a rectangle (`rect`: x, y, w, h), a polygon (`poly`: points) or a circle (`circle`: x, y is the centre, r is the radius; project owner decided 30/11/2026), in **world px** (32 px/tile), coordinates measured from the **bottom-left** corner of the item. An empty `collider` means it can be walked through (rugs, wall-hung items).
- Classification uses the existing fields: `function` (`null` = decoration) and `builtin`. Collision shapes do not depend on the class. Each item has a `trigger` mode for its `interact` shapes (project owner decided 02/12/2026): `auto` (default) takes effect while the character's feet are inside the area; `press` takes effect while the character's feet are inside the area **and** the player presses the interact key (needs a new realtime message, not there yet). In v1 `auto` runs for doors. `press` runs on the client for the `team_office` whiteboards, camera and meeting room A bookshelf (project owner decided 08/12/2026); the bookshelf has `function` `cabinet` and opens the Tủ tài liệu panel (project owner decided 13/12/2026): the HUD hint beside the character lists the items whose `interact` area holds the feet (at most 3, nearest first) and the key **E** (or a click on a row) interacts. A whiteboard opens its board and the bookshelf opens the document cabinet; the camera's action is a later feature, there is no realtime message for any of them, and `press` doors still do not run.
- **Godot-style occlusion order** (project owner decided 30/11/2026): each item has a **sort line** (`sortY`, equivalent to Godot's `y_sort_origin`), in the same coordinate system as the shapes, measured from the bottom left of the item. If not set by hand it is computed from the lowest visible bottom of the pieces. A character whose feet are above this line is behind the item, below it is in front. `z` is only a coarse layer, compared first; there is no "standing beside draws the character on top" rule.
- **Collision by state** (project owner decided 30/11/2026): `collider` is a map from state name → list of shapes, always with `default`. A state without its own shapes uses `default`; only items whose states differ declare more (v1: doors have `open`). State names other than `default` must be registered in one place in code.
- **Walls by sprite type** (project owner decided 30/11/2026): each wall tile is a special item; tiles with identical images are the same type and share the collision shape and `sortY` (like a TileSet). The wall type key is computed from the image, a human-readable name is optional.
- **Door interaction area**: a door whose `trigger` is `auto` opens while the character's feet are inside its `interact`; it closes again once outside. A door whose `trigger` is `press` does not open by itself. The door picture runs an animation through intermediate frames (§7.1, project owner decided 02/12/2026); the animation is only the drawing, the collision state changes immediately per `interact` as above. An `auto` door opens only when every registered `DoorGate` (in order) allows at least one person standing in `interact`; if the first `DoorGate` refuses, the door stays closed. Three built-in gates: area not yet unlocked (doors belonging to the area stay closed), zone room-locked (the entry judge denies occupants who have not unlocked before leaving, as well as outsiders without an accepted request or event pass), the person is not allowed into the zone (`zone_access`). A person inside a locked zone may move and stay there but cannot pass through the door to leave until they send `zone:unlock`; accepted requests and event passes still allow entry. The shared door stays open while any avatar's foot box overlaps its closed collider; it closes after all overlapping avatars clear and no nearby person passes its gates. A door carries its constraints ready in the map data: `areaKey` (the area whose gate holds the door, or `null`) and `zoneKey` (the `mapKey` of the zone the door leads into, or `null`). The data generator tool (`scripts/gen-team-office-map.ts`) infers these two fields once from the export file (the area whose gate rectangle contains the centre of the door's first `interact`; the zone within reach, i.e. the radius, of that shape) and reports an error naming the door when there are two candidates; runtime code only reads them, it does not guess from geometry. The door picture takes its state from this same decision (the same gates), there is no second door-opening rule in `world-view`. For gates, `DoorGateVerdict` and the `onOpen`/`onClose` hooks see `packages/core/src/sim/door/README.md`; registering a new rule is writing one gate function, without editing `syncDoors`.
- The shape data already drawn for `team_office` is in `design/collision.team_office.json` (items and wall types) until the official storage location is decided.

### 4.4 Object layer `zones`

| Object | Shape | Properties | Required |
|---|---|---|---|
| `zone:<key>` (for example `zone:meeting-a`) | rectangle or polygon | `title` string: default name ("Phòng họp A" (meeting room)) | yes |
| | | `privacy`: `open` \| `private` (default `open`; `private` deferred, 02 §2.2) | no |
| | | `mode`: `talk` \| `quiet` \| `stage` (default `talk`) | no |
| | | `capacity` int: recommended capacity (the UI warns, no hard block) | yes |
| | | `area` string: key of the area containing the zone (if the zone belongs to a not-yet-opened area) | no |
| `door:<key>` | rectangle over the door tiles | same `<key>` as the zone | yes, ≥ 1 |
| `stage:<key>` | rectangle | only with `mode: stage`, the speaker area | when `stage` |
| `label:<key>` | point | position of the zone name, padlock, calendar sign (default: centre of the zone's top edge) | no |

- `<key>` is kebab-case, stable forever within a template (the `zones` table references it). To change the display name, edit `zones.name` in the DB, do not change the key.
- Zones do not overlap each other. The lobby is an area, **not** a zone: standing in the lobby uses Proximity.
- When a zone is **ZoneLocked**, world treats the zone edge as a wall for outsiders; the `door:<key>` tiles are where the **Xin vào** (Ask to enter) button appears.
- The two meeting rooms (`meeting-a`, `meeting-b`) carry a lock sign on the wall right of their door: green **OPEN** while unlocked, red **CLSD** while ZoneLocked. The sign is a picture only; it neither blocks nor opens anything.

### 4.5 Object layers `items` and `spawns`

`items`: each object is a built-in SpaceItem (`builtin: true`).

| Tiled field | Type | Meaning |
|---|---|---|
| `name` | string kebab-case | Stable key within the template, for example `lobby-cabinet`. The server creates `space_items` by this key |
| property `item` | string | `itemKey` in `packages/core/src/catalog/items.ts`, an item with `builtin: true` (`cabinet`, `calendar`, `whiteboard`, `note_board`, `recorder`) |
| property `dir` | `down` \| `left` \| `right` \| `up` | Placement direction, default `down` |
| property `zone` | string | Key of the owning zone (required for the `recorder` and for a `whiteboard` in a zone) |
| position | point | Bottom-left corner of the footprint, tile-snapped |

Built-in items required in every template: `cabinet` (document cabinet) and `calendar` (calendar board) in the lobby; at least one `whiteboard` (space level 1 = 1 whiteboard). Only items with `builtin: true` in `items.ts` (`whiteboard`, `note_board`, `cabinet`, `calendar`, `recorder`) may be placed in the `items` layer; other fixed decorations use the `decor` layer.

Only `team_office` includes a `recorder`. Its one `meeting-b-recorder` belongs to `meeting-b` at tile (16, 5), facing down, on the drawn camera (`item_17`). That is its starting place: the recorder is a placed item, not part of the static map, and Owner and Admin can move it within meeting rooms. It is built in at level 1 and free. New spaces receive it on creation. A migration supplies it to existing team offices with meeting room B. More recorders can be bought from the shop and placed in a meeting room that has none.

`team_office` also includes one `meeting-b-note-board` in `meeting-b` at tile (22, 4), facing down. The map does not draw it: the server sends it as a SpaceItem and the client draws it. It is free and does not move. New spaces receive it on creation, and a migration supplies it to existing team offices with meeting room B, beside any item already on that wall. A team office whose wall has no free place for it gets none.

`spawns`: points named `spawn` (several points, only in the lobby area). The server picks the nearest free point, scattering randomly within a radius of 2 tiles so people entering at the same time do not overlap.

### 4.6 Areas (progressively unlocked)

Each area is a **group layer** `area:<key>` (for example `area:garden`). Phaser flattens the group into names `area:garden/floor`… Sub-layers:

| Sub-layer | Like root layer | Notes |
|---|---|---|
| `floor`, `floor-decor`, `walls`, `wall-decor`, `over`, `collision` | 1, 2, 3, 4, 7, 8 | Draw only the part belonging to the area |
| `decor`, `items` | 5, 6 | The area's items |
| `meta` (object) | — | `bounds` (rect/polygon: extent of the area), `gate` (rect: tiles blocked while locked, placed at the connecting door; in the map data the generator extends it along the wall line over every directly adjacent tile that a character can still partly stand in, so no walkable sliver is left beside the gate), properties `title` ("Sân thượng" (rooftop)), `cost` (Xu, proposed) |

- Root layers contain nothing inside an area's `bounds`. The exported map still contains every area.
- Area not yet opened: the client **does not create** the sub-layers, covers `bounds` with a **construction site** layer (tileset `construction`: bare ground, barriers, signs) with a construction project (Build) progress bar. World blocks every tile in `bounds` and the `gate` tiles.
- On receiving `area:unlocked`: the client creates the sub-layers (`TilemapLayer`, opened 1 time), runs fireworks, removes the construction site. The area's `floor` sub-layer uses an ordinary `TilemapLayer` (no GPU needed because it is small).
- The first area (lobby) is **not** an `area:`; it is in the root layers. Each template has 2 areas (space level 3 opens the 2nd area through a construction project).

### 4.7 Map build

`bun run maps:build` (proposed, located in `packages/world-view/scripts`) reads `map.json` and:
1. Checks layer names, `zone:`/`door:`/`area:` keys, that `itemKey` is in the catalog, one tileset per layer, each zone has a `door`.
2. Generates `grid.json` for `SpaceSim` (pure core, does not read Tiled): size, blocking bit array of the root layers, blocking bits per area, zone polygons, door tiles, spawn points, collision shapes (`collider`) and interaction areas (`interact`) of built-in items.
3. Checks paths: from spawn to every `door:` (BFS, with every area open and with no area open).

## 5. Depth sorting

| Group | Phaser depth | Notes |
|---|---|---|
| `floor` | 0 | |
| `floor-decor` | 1 | |
| Drop shadow | 2 | One ellipse sprite per object/character |
| `walls` | `1000 + sortY` of the wall type (same `y`: add `x / 100000`, then add 0.05 so a wall beats characters and items with the same `y`) | Each wall tile is an image sorted by `sortY` like items. When a character stands south of a wall, the wall is behind; north of the wall face nobody stands because it is blocked |
| `wall-decor`, wall-hung items | `1000 + sortY` of the wall tile it hangs on, plus 0.5 | Whiteboard, calendar, projector screen |
| **Y-sorted world** | `1000 + y` | Characters (`y` = feet), items (`y` = bottom of footprint), `decor` objects. Same `y`: add `x / 100000` |
| `over` | 100 000 | Lintels, roofs, tree canopies |
| Occluded character ghost | 100 001 | See below |
| Map indicators (names, bubbles, padlocks, signs) | 200 000+ | Size does not change with zoom |

- Items with multi-row footprints (4×2 meeting table) use `y` = bottom of the footprint. A character standing on the table's top row is still covered by the table because the character's feet cannot be inside the table's collision shape.
- A character whose feet are exactly on the line of a wall tile (for example standing on a wall cap tile without a collision shape) is behind that wall tile, so the order does not change between feet north of the line and feet touching the line.
- Wall-hung items sort by the line of the wall tile containing them (plus 0.5 to always be above that tile), not by a floor footprint.
- **Occlusion area**: when the body box of your own avatar (or the avatar being followed) intersects a non-empty tile of `over`, draw an extra copy of that avatar filled with one colour (`setTint(c).setTintMode(Phaser.TintModes.FILL)`, alpha 0.35) at depth 100 001. Applied only to at most 1–3 avatars (your own, people you are talking with) to save cost.
- Large tree canopies are split into 2 parts: the trunk is a `decor` object (y-sorted), the canopy is in `over`.

## 6. Map display and LOD

Map indicators are drawn with vector text/icons (not pixel art) at a fixed screen size. Names and bubbles are HTML elements the world view places over the canvas; the other indicators are drawn in Phaser, scaled `1/zoom`.

| Thing | Near (`near`) | Mid (`mid`) | Overview (`far`) |
|---|---|---|---|
| Characters | Layered sprite, full animation | Sprite, walk animation reduced to 2 frames (proposed) | A dot of 8 screen px, coloured by `Presence`; white border = yourself |
| Names (`displayName`) | Everyone, above the head, in the HUD font (`font.sans`) | Only friends and people in the same zone | Hidden, shown on hover/touch |
| Speaking ring | Glowing ring around the feet | Small ring | Blinking dot |
| Bubbles (`Bubble`) | Shown 4 seconds | Shortened to 1 line | Hidden |
| Emotes (`Emote`) | Above the head, 3 seconds | Above the head, smaller | Hidden |
| Zone name | Not drawn on the map (room name is in the room chip) | Not drawn | Not drawn |
| Padlock (ZoneLock) | At the door (`door:<key>`) and next to the zone name | Next to the zone name | Next to the zone name (**always visible**) |
| `private` zone | Small shield icon next to the name | Same as near | Same as near |
| "Đang có lịch: …" (Scheduled now: …) sign | Sign above the door, with the event name | Chip "Đang có lịch" (Scheduled now) | Calendar icon next to the zone name (always visible) |
| Zone in a meeting | — | — | Chip "🎥 4" (number of people in the zone with media) at the zone centre |
| Items | Full sprite, states | Sprite | Sprite (same GPU tiles), no glow outline |
| Construction site | Cover layer + progress bar + area name | Same as near | Cover layer + % |
| Glow outline when hovering an item | Yes (`filters.internal.addGlow()`) | No | No |

## 7. Items (SpaceItem) on the map

### 7.1 Size and picture (matches `packages/core/src/catalog/items.ts`)

`items.ts` is the source of truth for `itemKey`, price, `function`. The fields `footprint`, `placement`, `walkable` in it were written before there were assets, so they are a **draft**; **collision shapes are not taken from there** but from the item's `collider` (§4.3a). The table below only adds the picture part.

- `placement: 'floor'`: the footprint is the occupied floor tiles; the picture rises above the footprint.
- `placement: 'wall'`: the footprint is the **row of floor tiles against the foot of the north wall** (h = 1, w = number of tiles along the wall); the picture hangs on the **wall face** directly above (2 wall face rows). Wall-hung items have **no `collider` on the floor** (can be walked through); a person stands on the floor row in front to use it, that area is `interact`.

| `itemKey` | `function` | Footprint (items.ts) | placement | Picture (tiles, width × height) | Direction | Picture states |
|---|---|---|---|---|---|---|
| `whiteboard` | whiteboard | 2 × 1 | wall | 2 × 2 on the wall face | `down` | empty · has strokes (Board has content) |
| `note_board` | note_board | 2 × 1 | wall | 2 × 2 | `down` | empty · has sticky notes |
| `calendar` | calendar | 1 × 1 | wall | 1 × 1 | `down` | normal · red dot (has an event today) · lit (ongoing) |
| `fame_board` | fame_board | 2 × 1 | wall | 2 × 2 | `down` | text supplied by the server, drawn with Text |
| `projector` | projector | 3 × 1 | wall | 3 × 2 screen on the wall + small projector at the footprint | `down` | off · projecting (screen share texture onto the screen) |
| `cabinet` | cabinet | 2 × 1 | floor | 2 × 2 | `down` | closed · open (someone is viewing) |
| `radio` | radio | 1 × 1 | floor | 1 × 1 | `down` | off · on (musical notes flying) |
| `recorder` | recorder | 1 × 1 | floor | 1 × 2 | 4 directions | waiting · REC (red light blinking) |
| `mascot_cat` | mascot | 1 × 1, walk-through | floor | 1 × 1, walks by itself | 4 directions | sleeping · sitting · strolling · happy (proposed by number of people online: ≤ 1 · 2–4 · 5–9 · ≥ 10) |
| `potted_plant` | — | 1 × 1 | floor | 1 × 2 | `down` | |
| `big_plant` | — | 2 × 1 | floor | 2 × 3 (canopy wider than the footprint) | `down` | |
| `floor_lamp` | — | 1 × 1 | floor | 1 × 2 | `down` | off · lit |
| `bench` | — | 2 × 1 | floor | 2 × 1 | `down`, `up` | |
| `sofa` | — | 2 × 1 | floor | 2 × 2 | `down`, `up` | |
| `rug` | — | 2 × 2, walk-through | floor | 2 × 2, depth `floor-decor` | `down` | |
| `wall_clock` | — | 1 × 1 | wall | 1 × 2 | `down` | |
| `painting` | — | 1 × 1 | wall | 1 × 2 | `down` | |

- Desks, meeting tables, podiums, counters, fixed chairs are **not** in the sale catalog: place them as built-in template `SpaceItem`s (`builtin: true`), not bought, cannot be put away; each item consists of one or more picture pieces and carries `collider`/`interact` (§4.3a). The `decor` layer only keeps purely decorative pictures, no collision, no interaction. If they need to be sold later, add them to `items.ts` first.
- Item sprites: 16 px/tile art, anchor point at the **bottom left of the footprint**. States are horizontal frames in one spritesheet `<item-key-kebab>.png` (for example `mascot-cat.png`), column = state, row = direction (order `DIRS`). Doors specifically: the columns are the animation frames, from frame 0 (`default`) to frame `open`; an opening door runs forward from frame 0 to frame `open`, a closing door runs backward to frame 0, a change midway continues from the current frame in the new direction, 12 frames per second by default (project owner decided 02/12/2026).
- Direction: only items with several directions can be rotated (`left`/`right` may be flipped horizontally if the item is symmetric). No free rotation.

### 7.3 Item placement rules (checked by the server in `packages/core`)

1. The footprint lies entirely on floor tiles of the root layers or an **opened** area, not overlapping blocking tiles, not overlapping another item's footprint.
2. Does not block doors: placing on `door:*` tiles, `gate` tiles and the 1 tile directly before/after each door is forbidden.
3. Does not cut paths: after placing, BFS from spawn still reaches every `door:` (using `grid.json` + existing collision shapes).
4. A `placement: 'wall'` item can be placed only when the whole footprint row is against the foot of a north wall (the tile directly above is a wall face); not overlapping other hung items or `wall-decor`.
5. `zoneOnly` items (`projector`, `recorder`) must lie entirely inside a zone (assign `zoneId`); quantity limited by `limit` in `items.ts`. An item with `rooms` (the recorder: `meeting`) must lie in a zone of one of those kinds; every template zone declares its kind (`meeting`, `focus`, `pantry`, `garden`, `event`), so a new room of a kind needs no change to the items.
6. The number of placement slots by space level (12 · 24 · 40 · …) counts the total footprint of bought items, not counting built-in items.

## 8. Space templates (Template)

Every template has: a lobby (root layers) with the document cabinet, calendar, spawn; 3–5 zones; 2 progressively opened areas. Zone names are defaults, the space can change them.

| `template` key | Display name | Suits | Size (proposed) |
|---|---|---|---|
| `team_office` | Văn phòng nhóm (Team office) | Project teams, working groups | 60 × 40 tiles |
| `club_house` | Nhà CLB (Club house) | Clubs, communities | 70 × 45 tiles |
| `class_hall` | Dãy lớp (Classroom row) | Classes, student office hours, course groups | 64 × 42 tiles |
| `cozy_house` | Nhà chung (Shared house) | Friend groups, hanging out, fun | 50 × 36 tiles |

### 8.1 `team_office` · Văn phòng nhóm (Team office)

| Part | Key | Default name | privacy · mode · capacity |
|---|---|---|---|
| Lobby | (root) | Sảnh (lobby) | — |
| Zone | `zone:meeting-a` | Phòng họp A (meeting room) | open · talk · 10 |
| Zone | `zone:meeting-b` | Phòng họp B (meeting room) | open · talk · 6 |
| Zone | `zone:focus` | Góc yên lặng (quiet corner) | open · quiet · 12 |
| Zone | `zone:pantry` | Góc cà phê (coffee corner) | open · talk · 8 |
| Area 1 | `area:garden` | Vườn thư giãn (relaxation garden) (has `zone:garden` talk · 12) | Construction project 1,000 Xu |
| Area 2 | `area:event-hall` | Phòng sự kiện (event hall) (`zone:event-hall` stage · 50) | Construction project 2,000 Xu, needs space level 3 |
| Built-in items | | Lobby: `cabinet`, `calendar`. Meeting room A: `whiteboard`. Meeting room B: `whiteboard`, `note_board`, `recorder`. Coffee corner: `radio` at tile (4,26), the round table tile, standing on the table, ground elevation. Layer `decor`: desks × 6 (quiet corner), round tables, chairs (coffee corner), meeting tables (2 meeting rooms) | |

### 8.2 `club_house` · Nhà CLB (Club house)

| Part | Key | Default name | privacy · mode · capacity |
|---|---|---|---|
| Lobby | (root) | Sảnh (lobby) | — |
| Zone | `zone:hall` | Hội trường (assembly hall) | open · stage · 40 |
| Zone | `zone:team-a` | Phòng ban 1 (department room) | open · talk · 8 |
| Zone | `zone:team-b` | Phòng ban 2 (department room) | open · talk · 8 |
| Zone | `zone:lounge` | Góc trò chuyện (chat corner) | open · talk · 10 |
| Area 1 | `area:garden` | Vườn (garden) (the tree garden of Garden, `zone:garden-circle` talk · 12) | 1,000 Xu |
| Area 2 | `area:workshop` | Xưởng (workshop) (`zone:workshop` talk · 16, many whiteboards) | 2,000 Xu, space level 3 |
| Built-in items | | Lobby: `cabinet`, `calendar`. Assembly hall: `whiteboard`. Department rooms: `note_board`. Layer `decor`: podium, hall chairs, meeting tables | |

### 8.3 `class_hall` · Dãy lớp (Classroom row)

| Part | Key | Default name | privacy · mode · capacity |
|---|---|---|---|
| Lobby | (root) | Hành lang (corridor) | — |
| Zone | `zone:main-room` | Phòng chung (common room) | open · stage · 40 |
| Zone | `zone:group-1` | Phòng nhóm 1 (group room) | open · talk · 6 |
| Zone | `zone:group-2` | Phòng nhóm 2 (group room) | open · talk · 6 |
| Zone | `zone:group-3` | Phòng nhóm 3 (group room) | open · talk · 6 |
| Zone | `zone:reading` | Phòng đọc (reading room) | open · quiet · 16 |
| Zone | `zone:office` | Phòng tiếp (reception room) | private · talk · 4 (`private` deferred, `open` in this phase; 02 §2.2) |
| Area 1 | `area:courtyard` | Sân (courtyard) (`zone:courtyard` talk · 20) | 1,000 Xu |
| Area 2 | `area:lab` | Phòng thực hành (lab) (`zone:lab` talk · 12) | 2,000 Xu, space level 3 |
| Built-in items | | Corridor: `cabinet`, `calendar`. Common room: `whiteboard`. Each group room: `note_board`. Layer `decor`: podium, round tables, fixed bookshelves | |

### 8.4 `cozy_house` · Nhà chung (Shared house)

| Part | Key | Default name | privacy · mode · capacity |
|---|---|---|---|
| Lobby | (root) | Phòng khách (living room) | — |
| Zone | `zone:kitchen` | Bếp (kitchen) | open · talk · 8 |
| Zone | `zone:game-room` | Phòng chơi (game room) | open · talk · 8 |
| Zone | `zone:quiet-corner` | Góc yên lặng (quiet corner) | open · quiet · 6 |
| Area 1 | `area:rooftop` | Sân thượng (rooftop) (`zone:rooftop` talk · 12) | 1,000 Xu |
| Area 2 | `area:backyard` | Sân sau (backyard) (`zone:backyard` talk · 16, garden) | 2,000 Xu, space level 3 |
| Built-in items | | Living room: `cabinet`, `calendar`, `whiteboard`. Layer `decor`: sofa, dining table, game shelf | |

- Construction project prices per `_decisions.md` (1,000–2,000 Xu); other contribution ratios are decided by `02-domain.md`.
- The first version draws `team_office` (used for the demo), then `club_house`. The other two templates are drawn at beta.

## 9. Map evolution by space level (proposed)

| Space level | Visible change | How |
|---|---|---|
| 1 | Original map, ivory white walls, default floor | Original tilesets |
| 2 | Choose 1 of 3 wall/floor **palettes** (warm · cool · dark); plants on window sills | Tilesets `floor-l2-<palette>.png`, `walls-l2-<palette>.png` with the same tile layout; swap the tileset texture, do not change the map |
| 3 | Open the 2nd area; xóm name sign in the lobby; decorative lights in the lobby | Area + `decor` objects with property `minLevel: 3` |
| 4 | Red carpet, "Xóm nổi bật" (Featured xóm) flag in the lobby; stage expanded to 100 people | `decor` objects with `minLevel: 4`; stage zone raises `capacity` by level (server) |

- `decor` objects have an optional property `minLevel` (int): shown only when space level ≥ that value.
- Changing the palette is a space setting (Owner/Admin), stored in `spaces` (the DB agent decides the column).

## 10. Performance (proposed, measure with a real map)

| Measure | Reason |
|---|---|
| `floor`, `floor-decor` use `TilemapGPULayer` | 1 draw call per layer, cheap at overview zoom |
| Few tilesets, atlas for items (`items-atlas.png`) | Few texture switches, good batching |
| Characters pre-composited into 1 texture per Look (`13-avatar.md`) | 1 sprite per avatar instead of 3 |
| Overview: avatars become dots (1 shared texture, tinted) | 50–150 dots are almost free |
| Text (names) created only when it needs showing, destroyed when hidden long | Avoids 50 canvas texts at overview |
| Budget | 60 FPS with 50 avatars, 60 × 40 map, mid-range laptop (Intel Iris Xe / M1), Chrome |

## Change history

| Date | Change |
|---|---|
| 17/10/2026 | v0.1: first version |
| 04/11/2026 | The world spec is a draft written before there were assets. Collision follows item shapes (`collider`, `interact`, §4.3a), `footprint` remains only for snapping and placement rules; walls hug the wall foot; characters walk through each other; 6 px gap slipping; the character hitbox is a temporary constant. See `_decisions.md` |
| 30/11/2026 | §4.3a: `circle` shape, collision by state, walls by sprite type, `sortY`; foot box 28 × 14 (see `_decisions.md`). |
| 03/12/2026 | §3: foot box changed from 28 × 14 to 26 × 14 (see `_decisions.md`). |
| 02/12/2026 | §4.3a: `trigger` (`auto`/`press`) for `interact`; §4.1: `team_office` v1 takes drawing data from the `design/` tool instead of Tiled (see `_decisions.md`). |
| 02/12/2026 | §4.3a, §7.1: doors animate through the intermediate frames of the source sheet instead of switching frames instantly; drawing only (see `_decisions.md`). |
| 03/12/2026 | §4.2, §5: walls sort by `sortY` like items (depth `1000 + sortY`), wall-hung items are drawn on the line of the wall tile they hang on plus 0.5 instead of the fixed depths 3 and 4 (see `_decisions.md`). |
| 02/12/2026 | §1.3: the character set is three pre-coloured layers `body`, `outfit`, `hair` from Sprite Lab, replacing the 8-layer set (see `_decisions.md`). |
| 03/12/2026 | §4.3a: doors open only when the `DoorGate`s allow (area, room lock, `zone_access`); the client predicts with the same gates (see `_decisions.md`). |
| 03/12/2026 | §5: at the same `y`, a wall tile beats characters and items (plus 0.05), so a character does not jump in front of a wall when the feet touch the sort line (see `_decisions.md`). |
| 03/12/2026 | §4.3a: doors carry `areaKey` and `zoneKey` ready in the map data, inferred once by the data generator tool, instead of guessing from geometry at run time; the door picture takes its state from the gates (see `_decisions.md`). |
| 08/12/2026 | §4.3a: `press` triggers run for the whiteboards, camera and meeting room A bookshelf, with the interact key E and a HUD hint (see `_decisions.md`). |
| 13/12/2026 | §4.3a: the meeting room A bookshelf has `function` `cabinet` and opens the document cabinet; §7 the `shelf` item and its sprite states are removed (see `_decisions.md`). |
| 03/12/2026 | §4.6, §8.1: area names follow the decision of 03/11/2026; §8.4: the `cozy_house` whiteboard is in the living room; §10: three look layers (approved by the project owner, see `_decisions.md`) |
| 03/12/2026 | §4.6: the map data `gate` of an area covers the door tiles and the walkable tiles next to them in the wall line, derived by the data generator (see `_decisions.md`). |
| 07/12/2026 | §3.1: the camera never zooms out below 0.5; the 0.375 and 0.25 presets are removed (see `_decisions.md`). |
| 08/12/2026 | §3.2: elevation and stairs, decided but not implemented yet (see `_decisions.md`). |
| 08/12/2026 | §3.2: elevation and stairs implemented in the simulation, path finder, protocol and draw order; template data comes later. |
| 08/12/2026 | §3.2 Drawing: elevation changes the draw order only where something can be underneath (see `_decisions.md`). |
| 12/12/2026 | §4.3a: the locked-zone gate also checks occupants; Owner/Admin no longer bypass a room lock, and occupants unlock before leaving (see `_decisions.md`). |
| 12/12/2026 | §4.3a: accepted-request/event-pass entry remains valid; a shared door holds open while an avatar's foot box overlaps its closed collider, then closes after it clears (coordinator decided, see `_decisions.md`). |
| 08/12/2026 | §3.1: the presets are 2, 1, 0.5 only (whole ratios of the 32 px art); the fit-the-map zoom is removed; screens under 480 px start at 0.5 (see `_decisions.md`). |
| 08/12/2026 | §3.1: the minimum zoom is 1 (presets 2 and 1); the linear filtering at 0.5 is dropped (see `_decisions.md`). |
| 13/12/2026 | §4.5 adds a built-in recorder in meeting room B of `team_office` (owner decision on #340). |
| 27/12/2026 | Zones: the two meeting rooms get an OPEN/CLSD lock sign beside their door (project owner decision; see `_decisions.md`). |
| 27/12/2026 | §4.5 and placement rules: room kinds, and recorders sold for meeting rooms (project owner decided; see `_decisions.md`). |
| 27/12/2026 | §7.1: the wall clock and the painting take the full two-tile wall height and hang centred (project owner decided; see `_decisions.md`). |
| 27/12/2026 | §4.5: the built-in recorder can be moved (project owner decided; see `_decisions.md`). |
| 27/12/2026 | §4.5: `team_office` has a built-in note board in meeting room B again (F-COL-02; see `_decisions.md`). |
