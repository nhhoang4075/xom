import { HITBOX_H, HITBOX_W, type MapData } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import { EMPTY_TILE, type RenderMap } from "#src/maps/render-map.ts";

const FLOOR_COLOR = "#e9e9ee";
const WALL_COLOR = "#5a5a64";
const OUTSIDE_COLOR = "#3f3f57";

export function flatRenderMap(
  data: Pick<MapData, "mapKey" | "width" | "height" | "rows" | "zones" | "areas" | "spawns">,
): RenderMap {
  const floorRows = data.rows.map((row) => Array.from(row, (ch) => (ch === "#" ? EMPTY_TILE : 0)));
  const wallRows = data.rows.map((row) => Array.from(row, (ch) => (ch === "#" ? 0 : EMPTY_TILE)));
  return {
    mapKey: data.mapKey,
    width: data.width,
    height: data.height,
    pad: 0,
    outside: OUTSIDE_COLOR,
    drawn: false,
    floor: { tiles: [{ color: FLOOR_COLOR, ops: [] }], rows: floorRows },
    floorShadows: { tiles: [], rows: floorRows.map((r) => r.map(() => EMPTY_TILE)) },
    walls: {
      tiles: [{ color: WALL_COLOR, ops: [] }],
      rows: wallRows,
      sortY: wallRows.map((row, y) =>
        row.map((tile) => (tile === EMPTY_TILE ? EMPTY_TILE : (y + 1) * TILE_PX)),
      ),
    },
    itemKinds: [],
    items: [],
    zones: data.zones.map(({ mapKey, name, privacy, mode, rect }) => ({ mapKey, name, privacy, mode, rect })),
    areas: data.areas.map(({ areaKey, bounds }) => ({ areaKey, bounds })),
    spawns: data.spawns,
    hitbox: { w: HITBOX_W, h: HITBOX_H },
  };
}
