# 12 · World: style, map data, rendering, items and space template

> Scope: the map, furniture and on-map indicators drawn in the Phaser canvas. React UI above the canvas is in `10-ui.md`; avatar artwork and animation are in `13-avatar.md`.
> Names follow `00-glossary.md`. The only current space template is `team_office`.

## 1. Art direction

The world uses LimeZu Modern Interiors and Modern Exteriors artwork with Xóm-authored map edits and additions. Its view is 3/4 from above on an orthogonal grid. World tiles are 32 × 32 px; source art tiles are 16 × 16 px and are built at 2× with nearest-neighbour scaling.

LimeZu source assets and modified source sheets stay in private storage. Do not include original assets in the public repository or distribute them. Credit LimeZu in the app's credits page and in `ASSETS-CREDITS.md`. The app may use the assets in commercial and non-commercial projects and may modify them under the asset license; it may not resell or redistribute the asset files.

Map text and interface icons use the UI font and design tokens so they remain legible over pixel art. Do not draw interface labels into map tiles.

## 2. Visual style

### 2.1 View and item placement

| Rule | Value |
|---|---|
| View | 3/4 from above; orthogonal, square 32 px world tiles |
| Wall picture | A top ledge and wall face; the drawn collision follows the wall data |
| Item footprint | Tile-sized placement bounds; the picture may rise above the footprint |
| Floor-item anchor | Bottom-left of its footprint |
| Wall item | Drawn on the wall face above its footprint; its picture is centered on the wall height defined for that item |
| Rotation | Use the item's supported directions; do not rotate freely |

### 2.2 Light, shadow and interface

There is no dynamic day/night lighting. Avatars have a soft ellipse shadow of 24 × 8 world px, placed 1 px above the feet. A floor item with a collider has a shadow sized from that collider; doors and wall items have none.

Use the UI font and tokens for on-map labels, signs and icons. Keep their size fixed in screen pixels as camera zoom changes.

### 2.3 Pixel detail

Use a small number of clear colour steps per material. Functional items must be recognizable at the near zoom level. The source sheets and in-world item pictures are authored at 16 px per tile.

## 3. Sizes, grid and snapping

| Item | Value | Notes |
|---|---|---|
| World tile | 32 × 32 px | Shared world coordinate unit |
| Source art tile | 16 × 16 px | Built at 2× |
| Avatar frame | 32 × 64 world px | See `13-avatar.md` |
| Avatar position | Center of the feet at `x, y` | Server and client use the same anchor |
| Avatar foot collision box | 26 × 14 px | Centered on the foot point |
| Avatar-to-avatar collision | None | Avatars can pass through each other |
| Gap slipping | Up to 6 px of obstacle overlap | Movement can nudge through small gaps |
| Item placement | Tile-snapped | The footprint and the item's drawn collision are distinct |
| Current map | 60 × 35 tiles | `team_office` |

### 3.1 Zoom and pixel-art display

| Preset | Camera zoom | Screen pixels per tile | Zoom level |
|---|---:|---:|---|
| Default | 1 | 32 | `near` |
| Close | 2 | 64 | `near` |

The camera minimum is 1. The mouse wheel and pinch gesture step between presets; zoom is not continuous and there is no fit-to-map or overview preset. The default is zoom 1 on every screen size. Pixel art uses nearest-neighbour filtering. Both available presets render the `near` zoom level.

### 3.2 Elevation and stairs

Map data may define several walkable elevations at the same map point. Elevation is an integer; ground is 0. The server computes it during movement, and the client prediction uses the same map data.

| Subject | Rule |
|---|---|
| Floors and collision | Each elevation has its own walkable surfaces and colliders. A raised surface is walkable only on its defined surface. A solid raised surface also blocks the ground beneath it. |
| Stairs | Each stair joins a lower and upper elevation and declares which end is upper. Enter from an end at that end's elevation; elevation changes only when leaving the other end. Turning back keeps the entry elevation. |
| Seeing and hearing | Elevation does not change zone, distance or communication rules. |
| Items and doors | Each item, door and interaction area belongs to one elevation and only works for an avatar on it. |
| Path finding | Search `(x, y, elevation)`; an overlapping click targets the topmost visible surface. |
| Drawing | Do not visually lift the avatar. Elevation changes draw order only where a walkable lower surface can be seen beneath the upper one. |

The `team_office` event stage has a solid surface at elevation 1 and two stairs between elevations 0 and 1.

## 4. Map data and authoring

### 4.1 Files and generation

The `team_office` drawing source is the design tool data, not a Tiled map.

| Thing | Path | Role |
|---|---|---|
| Layout source | `design/world-layout.team_office.compact.json` | Room, floor, wall, area and spawn layout |
| Collision and item export | `design/collision-export.team_office.json` | Drawn collision, interaction and item geometry |
| Core map data | `packages/core/src/sim/maps/team-office.data.ts` | Generated simulation map, zones, doors, built-in items and elevation data |
| Render map data | `packages/world-view/src/maps/team-office.render.json` | Generated floor, wall and item drawing data |

Generate core map data with `bun run scripts/gen-team-office-map.ts`. Generate the committed render data with `bun run maps:build`. Do not edit generated map files by hand.

### 4.2 Render layers

Render data has a floor grid, floor-shadow grid, sorted walls and an optional `over` grid. The current `team_office` map has no `over` grid. Floor and floor shadows use GPU tile layers; each wall tile is drawn at its own sort line so it can pass in front of or behind an avatar. The render grid has a two-tile pad around the 60 × 35 map.

The rendered placed-item set comes from the collision export. Its generated data currently contains 123 placed objects and 67 distinct item keys. The template's built-in SpaceItems are generated separately from the layout's named items.

### 4.3 Map geometry

Map collision shapes are rectangles, polygons or circles. Wall and item shapes are authored in the design data and generated into the map. Items also define interaction shapes. The server uses this map data for movement and item placement; the client uses it for prediction and the collision overlay.

### 4.3a Doors, collision and interactions

Each door has a stable key, trigger shapes, an optional trigger mode and precomputed `areaKey` and `zoneKey` bindings. The map generator resolves those bindings from the design; runtime code does not infer them from geometry.

Doors use closed and open collider states. An automatic door opens while at least one avatar in its trigger is allowed through the applicable gates. Gates check the locked area, room lock and zone access. The movement step applies the same entry checks as the door. A door remains open while an avatar's foot box overlaps its closed collider, then closes after the avatar clears it.

An Owner or Admin does not bypass a room lock. An avatar already inside a locked room must have the room unlocked before leaving. Accepted entry requests and valid event passes permit entry.

Door animation changes the picture only; collision follows the gate state immediately. The picture moves between the default and open frames at 12 frames per second and reverses from its current frame if the state changes.

The current map exposes press interactions for the built-in whiteboards, note board, recorder and document cabinet. The interaction prompt uses the existing interaction key. The table-tennis item uses its own interaction rules.

### 4.4 Zones

Zone rectangles do not overlap. The lobby is not a zone. A space can rename a zone and configure its privacy and mode; the map keys stay stable.

| Zone key | Default name | Privacy | Mode | Kind | Bounds (tile x, y; width × height) |
|---|---|---|---|---|---|
| `meeting-a` | Phòng họp A | `open` | `talk` | `meeting` | (1, 4); 13 × 10 |
| `meeting-b` | Phòng họp B | `open` | `talk` | `meeting` | (15, 4); 10 × 10 |
| `focus` | Góc yên lặng | `open` | `quiet` | `focus` | (18, 23); 23 × 11 |
| `pantry` | Góc cà phê | `open` | `talk` | `pantry` | (1, 23); 16 × 11 |
| `garden` | Vườn thư giãn | `open` | `talk` | `garden` | (42, 18); 17 × 16 |
| `event-hall` | Phòng sự kiện | `open` | `stage` | `event` | (44, 4); 15 × 13 |

The two meeting rooms have a LimeZu OPEN/CLSD wall sign beside the door. It follows the room lock state and is not a purchasable item. Zone names are not drawn on the map; the room chip shows the name.

### 4.5 Built-in items

Built-in items are template SpaceItems created with the space. Their `templateObjectKey` identifies the template placement.

| Template object key | Item | Tile | Zone |
|---|---|---:|---|
| `lobby-cabinet` | `cabinet` | (30, 1) | Lobby |
| `lobby-calendar` | `calendar` | (36, 1) | Lobby |
| `meeting-a-whiteboard` | `whiteboard` | (7, 3) | `meeting-a` |
| `meeting-b-whiteboard` | `whiteboard` | (19, 3) | `meeting-b` |
| `meeting-b-note-board` | `note_board` | (22, 4) | `meeting-b` |
| `pantry-radio` | `radio` | (4, 26) | `pantry` |
| `meeting-b-recorder` | `recorder` | (16, 5) | `meeting-b` |

The radio, cabinet, calendar, built-in whiteboards and note board cannot be moved or stored. The built-in recorder can be moved but cannot be stored. Purchased items can be moved and stored.

### 4.6 Areas

The map has two progressively unlocked areas. Each area's bounds and gate cells are part of the generated map data. Until unlocked, the area bounds and gate cells block movement.

| Area key | Bounds | Gate |
|---|---|---|
| `garden` | (42, 17), 17 × 17 tiles | (41, 18), 1 × 3 tiles |
| `event-hall` | (44, 3), 15 × 13 tiles | (43, 13), 1 × 3 tiles |

The map keeps every area's drawing data in its generated output. A locked area is shown as a construction site with a construction project and progress. On `area:unlocked`, show the area's map content and remove the construction overlay.

The lobby spawn points are (18, 16), (21, 16) and (24, 16).

### 4.7 Map build

`bun run maps:build` reads the layout and collision export and writes `packages/world-view/src/maps/team-office.render.json`. The core map generator reads the same design data and writes `packages/core/src/sim/maps/team-office.data.ts`. Both outputs are deterministic and must be regenerated after a design export.

The map build validates the wall and item drawing data, sort lines, item recipes and map dimensions. Core map checks validate collision, zones, door bindings, areas, elevation data and spawn reachability.

## 5. Depth sorting

| Group | Phaser depth | Rule |
|---|---:|---|
| Floor | 0 | GPU tile layer |
| Floor decoration | 1 | Reserved for floor-level decorative tiles |
| Shadows | 2 | Below the sorted world |
| Walls | `1000 + sortY + x / 100000 + 0.05` | Wall tiles sort against avatar feet and items; the extra 0.05 makes a wall win ties |
| Wall decoration | `1000 + wallSortY + 0.5` | Wall-hung items sit above the wall tile they use |
| Sorted world | `1000 + y + x / 100000` | Avatars sort by feet; items use their exported sort line or the bottom of their footprint |
| `over` | 100000 | Optional roof and canopy layer |
| Occlusion copy | 100001 | Fills an avatar silhouette when its body box intersects an occupied `over` tile |
| Map indicators | 200000+ | Above the world and fixed in screen size |

The avatar occlusion copy is limited to the followed avatar and uses a 0.35 alpha fill. The current `team_office` render data has no `over` layer, so it draws no occlusion copies.

## 6. Map display and zoom levels

Map labels and chat bubbles use the UI font and fixed screen sizing. Both camera presets use `near`, so the mid and far code paths are not reachable with the current camera controls. Render the near-level display as follows:

| Thing | Near-level display |
|---|---|
| Avatars | Layered sprite with full idle and walk animation |
| Names | Every avatar's display name |
| Speaking | Glowing ring at the avatar's feet |
| Chat bubbles | Shown for 4 seconds; up to 3 lines, 120 characters and 200 px wide |
| Emotes | Shown above the avatar for 3 seconds; see `13-avatar.md` |
| Zone names | Not drawn on the map; shown in the room chip |
| Private zone | Small shield beside the zone name in the room chip |
| Zone lock state | Padlock at the zone label anchor; meeting rooms also have an OPEN/CLSD sign beside the door |
| Scheduled event | Sign above the zone door with the event name and time |
| Recording state | Recorder badge while a recording is active |
| Item hover | Glow outline on the hovered item |
| Construction area | Construction overlay and progress UI while locked |

## 7. Items (SpaceItem) on the map

### 7.1 Item catalog, placement and picture

`packages/core/src/catalog/items.ts` defines item keys, catalog prices and functions. Collision and sort geometry for floor items follows the owner's drawings. A wall item's footprint is the row of floor tiles at the wall; its picture hangs on the wall. Wall art does not add a floor collider.

Current purchasable items:

| Item key | Display name | Price (Xu) | Placement and footprint | Room restriction |
|---|---|---:|---|---|
| `mascot_cat` | Mèo | 400 | Floor, 1 × 1; walkable | — |
| `potted_plant` | Cây nhỏ | 30 | Floor, 1 × 1 | — |
| `wall_clock` | Đồng hồ treo tường | 50 | Wall, 1 × 1 footprint; 2 tiles high, centered | — |
| `painting` | Tranh | 100 | Wall, 1 × 1 footprint; 2 tiles high, centered | — |
| `floor_lamp` | Đèn cây | 60 | Floor, 1 × 1 | — |
| `big_plant` | Cây lớn | 60 | Floor, 2 × 1 | — |
| `balloon_yellow`, `balloon_blue`, `balloon_red`, `balloon_green` | Balloons | 20 each | Floor, 1 × 1; walkable | — |
| `easel` | Giá tranh | 100 | Floor, 1 × 1 | — |
| `christmas_tree` | Thông Giáng sinh | 150 | Floor, 2 × 1 | — |
| `snack_fridge` | Đồ ăn vặt | 200 | Floor, 2 × 1 | — |
| `piano` | Piano | 400 | Floor, 2 × 1 | — |
| `gold_statue` | Tượng vàng | 500 | Floor, 1 × 1 | — |
| `recorder` | Máy quay | 750 | Floor, 1 × 1 | Meeting rooms only; one per room |

The recorder purchase is charged to the space fund and requires a vote because its price is above 500 Xu. It has no hourly fee. The built-in meeting room B recorder stays free.

The radio is built into the template and is not sold. The whiteboard, note board, fame board and projector are not sold; built-in whiteboards remain functional. Bench and sofa are not sold. There is no purchasable room shelf.

The wall clock and painting fill two wall tiles vertically and are centered on the wall. The note board footprint is 2 × 1 tiles. Collision shapes for placed items are defined by their drawing data, not inferred from picture height.

### 7.2 Item sprites

Item pictures are built from the drawing data. A rendered item recipe defines its picture pieces, state, source rectangle, offset and drawing layer. The bottom-left of the footprint is the anchor. Door pictures animate between their open and closed frames; this animation does not delay collision changes.

### 7.3 Item placement rules

The server validates placement against the current map:

1. The full footprint must be on a walkable floor in the lobby or an unlocked area.
2. It cannot overlap a built-in item, another purchased item, a door clearance or an area gate.
3. A wall item must fit against a wall face and cannot overlap other wall decoration.
4. A `zoneOnly` item must lie in one zone. An item with `rooms` must use a zone whose kind is allowed.
5. Adding the item's collision shape cannot cut off a path from a spawn to a door.
6. Space item slots count placed purchased items, not their footprint and not built-in items. Levels 1–4 have 12, 24, 40 and 60 slots.

The recorder is limited to meeting zones and one per room. Only purchased items and the built-in recorder may be edited. Purchased items may be moved or stored. The built-in recorder may be moved but not stored.

World movement does not block avatars on purchased-item collision shapes.

## 8. Space templates (Template)

Only `team_office` is the current template. It is 60 × 35 tiles and contains the lobby, six zones, two areas, and the built-in items listed in §§4.4–4.6.

### 8.1 `team_office` · Văn phòng nhóm

| Part | Key | Default name | Mode · kind |
|---|---|---|---|
| Lobby | root | Lobby | — |
| Zone | `meeting-a` | Phòng họp A | `talk` · `meeting` |
| Zone | `meeting-b` | Phòng họp B | `talk` · `meeting` |
| Zone | `focus` | Góc yên lặng | `quiet` · `focus` |
| Zone | `pantry` | Góc cà phê | `talk` · `pantry` |
| Area zone | `garden` | Vườn thư giãn | `talk` · `garden` |
| Area zone | `event-hall` | Phòng sự kiện | `stage` · `event` |

## 9. Map evolution by space level

| Space level | Visible change | Map data |
|---|---|---|
| 1 | Original map, ivory walls and default floor | Base tiles and first area |
| 2 | Choose one of three wall and floor palettes; add plants to window sills; unlock the space's emote set | Same tile layout with palette-specific art |
| 3 | Unlock the second area; add the xóm name sign and decorative lobby lights | Area data and decorations with `minLevel: 3` |
| 4 | Add a red carpet and featured-space flag; raise stage capacity to 100 | Decorations with `minLevel: 4`; stage capacity follows space level |

The wall and floor palette is a space setting editable by Owner or Admin. Decorations with `minLevel` appear at or above that space level.

## 10. Performance

The world targets 60 FPS with 50 avatars on a mid-range laptop and the 60 × 35 `team_office` map.

| Measure | Rule |
|---|---|
| Floor layers | Use GPU tile layers for the floor and floor shadows |
| Walls and items | Keep per-cell wall sort lines and item recipes in generated render data |
| Avatars | Compose body, outfit and hair into one texture and draw one sprite per avatar (`13-avatar.md`) |
| Labels | Create only visible name and bubble labels; destroy labels after they have stayed hidden for 10 seconds |
