import { TILE_PX } from "@xom/protocol/enums";
import { sortLineY } from "#src/items/item-geometry.ts";

export interface ExportedWallKind {
  key: string;
  sortY: number;
  cells: readonly { x: number; y: number }[];
}

export interface TeamOfficeWallsExport {
  walls: readonly ExportedWallKind[];
}

export type WallSortLines = ReadonlyMap<string, number>;

export const cellKey = (tx: number, ty: number): string => `${tx},${ty}`;

export function wallSortLines(exported: TeamOfficeWallsExport): WallSortLines {
  const lines = new Map<string, number>();
  for (const kind of exported.walls)
    for (const cell of kind.cells) {
      const tx = cell.x / TILE_PX;
      const ty = cell.y / TILE_PX - 1;
      if (!Number.isInteger(tx) || !Number.isInteger(ty))
        throw new Error(`wall cell ${cell.x},${cell.y} of ${kind.key} is not aligned to the tile grid`);
      const key = cellKey(tx, ty);
      if (lines.has(key)) throw new Error(`wall cell ${key} is listed twice in the design export`);
      lines.set(key, sortLineY(cell.y, kind.sortY));
    }
  return lines;
}
