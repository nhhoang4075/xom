import { type MapData, TILE_PX } from "@xom/core/sim";

export type MapPreviewBox = { x: number; y: number; width: number; height: number };

export function mapPreviewBox(map: MapData): MapPreviewBox {
  let minX = map.width;
  let minY = map.height;
  let maxX = -1;
  let maxY = -1;
  map.rows.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      if (row[tx] === "#") continue;
      minX = Math.min(minX, tx);
      maxX = Math.max(maxX, tx);
      minY = Math.min(minY, ty);
      maxY = Math.max(maxY, ty);
    }
  });
  if (maxX < 0) {
    minX = 0;
    minY = 0;
    maxX = map.width - 1;
    maxY = map.height - 1;
  }
  return {
    x: minX * TILE_PX,
    y: minY * TILE_PX,
    width: (maxX - minX + 1) * TILE_PX,
    height: (maxY - minY + 1) * TILE_PX,
  };
}

export type ScreenRect = { left: number; top: number; width: number; height: number };

export function minimapToWorld(
  client: { x: number; y: number },
  rect: ScreenRect,
  box: MapPreviewBox,
): { x: number; y: number } | null {
  if (rect.width <= 0 || rect.height <= 0 || box.width <= 0 || box.height <= 0) return null;
  const scale = Math.min(rect.width / box.width, rect.height / box.height);
  const offsetX = (rect.width - box.width * scale) / 2;
  const offsetY = (rect.height - box.height * scale) / 2;
  const x = box.x + (client.x - rect.left - offsetX) / scale;
  const y = box.y + (client.y - rect.top - offsetY) / scale;
  const slack = 1e-6;
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  if (x < box.x - slack || y < box.y - slack || x > right + slack || y > bottom + slack) return null;
  return { x: Math.min(Math.max(x, box.x), right), y: Math.min(Math.max(y, box.y), bottom) };
}
