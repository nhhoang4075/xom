import { type MapData, templateMap } from "@xom/core/sim";
import type { RenderMap } from "#src/maps/render-map.ts";

export function collisionMapFor(map: Pick<RenderMap, "mapKey">): MapData {
  return templateMap(map.mapKey);
}
