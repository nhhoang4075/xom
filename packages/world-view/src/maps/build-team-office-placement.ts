import type { ItemPlacementGeometry } from "@xom/core/rules/item-placement";
import { TILE_PX } from "@xom/core/sim/map";
import type { TeamOfficeLayout } from "#src/maps/build-team-office-render.ts";
import { ART_SCALE, EMPTY_TILE, type RenderMap } from "#src/maps/render-map.ts";

export function buildTeamOfficePlacement(layout: TeamOfficeLayout, map: RenderMap): ItemPlacementGeometry {
  const { width, height, pad } = map;
  const rows = (character: (x: number, y: number) => string) =>
    Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => character(x, y)).join(""),
    );
  const frameByKey = new Map(map.itemKinds.map(({ key, frame }) => [key, frame]));
  return {
    floor: rows((x, y) => ((map.floor.rows[y + pad]?.[x + pad] ?? EMPTY_TILE) === EMPTY_TILE ? "#" : ".")),
    wallFaces: rows((x, y) => (layout.walls[y - 1]?.[x] === "#" && layout.walls[y]?.[x] !== "#" ? "#" : ".")),
    items: map.items
      .filter((item) => item.placement === "floor" && item.doorKey === undefined && !item.elevation)
      .map(({ footprint }) => footprint),
    wallDecor: map.items
      .filter((item) => item.group === "wall-decor" && item.doorKey === undefined)
      .map(({ key, x, y }) => {
        const frame = frameByKey.get(key);
        if (!frame) throw new Error(`Missing frame for wall decoration ${key}`);
        const tx = Math.floor(x / TILE_PX);
        const ty = Math.floor((y - frame.h * ART_SCALE) / TILE_PX);
        return {
          tx,
          ty,
          tw: Math.ceil((x + frame.w * ART_SCALE) / TILE_PX) - tx,
          th: Math.ceil(y / TILE_PX) - ty,
        };
      }),
    doors: layout.doors.map(({ x, y, w, h }) => ({ tx: x, ty: y, tw: w, th: h })),
  };
}
