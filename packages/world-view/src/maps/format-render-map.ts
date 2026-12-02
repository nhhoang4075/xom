/** Serialises a {@link RenderMap} to stable JSON: one draw op per line so a changed design gives a readable diff. */
import type { RenderMap } from "#src/maps/render-map.ts";

/** Stable text of `render.json`: same input, same bytes. */
export function formatRenderMap(map: RenderMap): string {
  const { walls, ...rest } = map;
  const head = JSON.stringify(rest, null, 1);
  const ops = walls.map((op) => `  ${JSON.stringify(op)}`).join(",\n");
  return `${head.slice(0, -2)},\n "walls": [\n${ops}\n ]\n}\n`;
}
