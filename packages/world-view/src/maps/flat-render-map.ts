/** Plain render data for maps that have no drawn art yet: flat floor, wall tiles from the sim `rows`. */
import { HITBOX_H, HITBOX_W, type MapData } from "@xom/core/sim";
import { ART_TILE_PX, type DrawOp, EMPTY_CELL, type RenderMap } from "#src/maps/render-map.ts";

const FLOOR_COLOR = "#e9e9ee";
const WALL_COLOR = "#5a5a64";
const OUTSIDE_COLOR = "#3f3f57";

/** Builds a {@link RenderMap} from sim map data: every free tile is flat floor, every `#` tile is a flat wall block. */
export function flatRenderMap(
  data: Pick<MapData, "mapKey" | "width" | "height" | "rows" | "zones" | "areas" | "spawns">,
): RenderMap {
  const walls: DrawOp[] = [];
  const floorRows: string[] = [];
  data.rows.forEach((row, ty) => {
    let line = "";
    for (let tx = 0; tx < data.width; tx++) {
      if (row[tx] === "#") {
        walls.push(["fill", WALL_COLOR, tx * ART_TILE_PX, ty * ART_TILE_PX, ART_TILE_PX, ART_TILE_PX]);
        line += EMPTY_CELL;
      } else line += "0";
    }
    floorRows.push(line);
  });
  return {
    mapKey: data.mapKey,
    width: data.width,
    height: data.height,
    pad: 0,
    outside: OUTSIDE_COLOR,
    floor: { sheet: "floors", palette: [[-1, -1, FLOOR_COLOR]], rows: floorRows },
    floorShadows: { sheet: "shadows", palette: [], rows: floorRows.map((r) => EMPTY_CELL.repeat(r.length)) },
    walls,
    zones: data.zones.map(({ mapKey, name, privacy, mode, rect }) => ({ mapKey, name, privacy, mode, rect })),
    areas: data.areas.map(({ areaKey, bounds }) => ({ areaKey, bounds })),
    spawns: data.spawns,
    hitbox: { w: HITBOX_W, h: HITBOX_H },
  };
}
