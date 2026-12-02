import type { RenderMap, SortedTileGrid, TileGrid } from "#src/maps/render-map.ts";

const rowLines = (rows: readonly (readonly number[])[]): string =>
  rows.map((r) => `   ${JSON.stringify(r)}`).join(",\n");

const grid = (g: TileGrid | SortedTileGrid): string => {
  const sorted = "sortY" in g ? `,\n  "sortY": [\n${rowLines(g.sortY)}\n  ]` : "";
  return `{\n  "tiles": [\n${g.tiles.map((t) => `   ${JSON.stringify(t)}`).join(",\n")}\n  ],\n  "rows": [\n${rowLines(g.rows)}\n  ]${sorted}\n }`;
};

const linePerEntry = (entries: readonly unknown[]): string =>
  `[\n${entries.map((e) => `  ${JSON.stringify(e)}`).join(",\n")}\n ]`;

export function formatRenderMap(map: RenderMap): string {
  const { floor, floorShadows, walls, over, itemKinds, items, ...rest } = map;
  const head = JSON.stringify(rest, null, 1);
  const overGrid = over ? `,\n "over": ${grid(over)}` : "";
  return `${head.slice(0, -2)},\n "floor": ${grid(floor)},\n "floorShadows": ${grid(floorShadows)},\n "walls": ${grid(walls)}${overGrid},\n "itemKinds": ${linePerEntry(itemKinds)},\n "items": ${linePerEntry(items)}\n}\n`;
}
