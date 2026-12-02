import type { PNG } from "pngjs";
import { SOURCE_SHEET_HEIGHT, SOURCE_SHEET_WIDTH } from "#src/look/sheet-layout.ts";
import { ART_SCALE } from "#src/maps/render-map.ts";
import { scalePng } from "./scale-png.ts";

export interface AvatarBakeResult {
  baked: string[];
  missing: string[];
}

export function bakeAvatarSheets(
  files: readonly string[],
  readSource: (file: string) => PNG | null,
  write: (file: string, sheet: PNG) => void,
): AvatarBakeResult {
  const result: AvatarBakeResult = { baked: [], missing: [] };
  for (const file of files) {
    const source = readSource(file);
    if (!source) {
      result.missing.push(file);
      continue;
    }
    if (source.width !== SOURCE_SHEET_WIDTH || source.height !== SOURCE_SHEET_HEIGHT)
      throw new Error(
        `${file} is ${source.width}x${source.height}, expected ${SOURCE_SHEET_WIDTH}x${SOURCE_SHEET_HEIGHT}`,
      );
    write(file, scalePng(source, ART_SCALE));
    result.baked.push(file);
  }
  return result;
}
