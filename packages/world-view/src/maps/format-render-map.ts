import type { RenderMap, TileGrid } from "#src/maps/render-map.ts";

const grid = (g: TileGrid): string =>
  `{\n  "tiles": [\n${g.tiles.map((t) => `   ${JSON.stringify(t)}`).join(",\n")}\n  ],\n  "rows": [\n${g.rows
    .map((r) => `   ${JSON.stringify(r)}`)
    .join(",\n")}\n  ]\n }`;

export function formatRenderMap(map: RenderMap): string {
  const { floor, floorShadows, walls, ...rest } = map;
  const head = JSON.stringify(rest, null, 1);
  return `${head.slice(0, -2)},\n "floor": ${grid(floor)},\n "floorShadows": ${grid(floorShadows)},\n "walls": ${grid(walls)}\n}\n`;
}
