import { PNG } from "pngjs";
import { ART_SCALE } from "#src/maps/render-map.ts";
import type { SpaceItemPiece } from "#src/scene/space-item-sources.ts";
import type { SheetLoader } from "./bake-item-sheet.ts";
import { compositeOver } from "./composite-pixel.ts";
import { scalePng } from "./scale-png.ts";

function compose(pieces: readonly SpaceItemPiece[], loadSheet: SheetLoader): PNG {
  const width = Math.max(...pieces.map((p) => p.dx + p.w));
  const height = Math.max(...pieces.map((p) => p.dy + p.h));
  const out = new PNG({ width, height });
  for (const piece of pieces) {
    const source = loadSheet(piece.file);
    for (let y = 0; y < piece.h; y++)
      for (let x = 0; x < piece.w; x++) {
        const s = ((piece.sy + y) * source.width + piece.sx + x) * 4;
        compositeOver(
          out.data,
          ((piece.dy + y) * width + piece.dx + x) * 4,
          source.data[s] as number,
          source.data[s + 1] as number,
          source.data[s + 2] as number,
          source.data[s + 3] as number,
        );
      }
  }
  return out;
}

function trim(image: PNG): PNG {
  let left = image.width;
  let top = image.height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < image.height; y++)
    for (let x = 0; x < image.width; x++) {
      if (image.data[(y * image.width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  if (right < 0) throw new Error("space item sprite is fully transparent");
  const out = new PNG({ width: right - left + 1, height: bottom - top + 1 });
  PNG.bitblt(image, out, left, top, out.width, out.height, 0, 0);
  return out;
}

export function bakeSpaceItem(
  pieces: readonly SpaceItemPiece[],
  loadSheet: SheetLoader,
  { untrimmed }: { untrimmed: boolean },
): PNG {
  const image = compose(pieces, loadSheet);
  return scalePng(untrimmed ? image : trim(image), ART_SCALE);
}
