import { getFurniture } from "@xom/core/catalog/items";
import { wallItemHeight } from "@xom/core/rules/item-placement";
import { TILE_PX } from "@xom/core/sim/map";
import type { SpaceItem } from "@xom/protocol";

export function editableItemAt(
  items: readonly SpaceItem[],
  point: { x: number; y: number },
): SpaceItem | null {
  const hits = items.filter((item) => {
    const definition = getFurniture(item.itemKey);
    if (!definition || item.tx === null || item.ty === null) return false;
    const { w, h } = definition.footprint;
    const wallHeight = wallItemHeight(item.itemKey);
    const bottom = (wallHeight === undefined ? item.ty + 1 : item.ty) * TILE_PX;
    const top = bottom - (wallHeight ?? h + 1) * TILE_PX;
    const left = item.tx * TILE_PX;
    return point.x >= left && point.x < left + w * TILE_PX && point.y >= top && point.y < bottom;
  });
  return hits.sort((a, b) => (b.ty ?? 0) - (a.ty ?? 0))[0] ?? null;
}
