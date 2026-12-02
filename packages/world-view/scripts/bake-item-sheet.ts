import { PNG } from "pngjs";
import { ART_SCALE, ART_TILE_PX, type ItemKind, type ItemPiece } from "#src/maps/render-map.ts";
import { compositeOver } from "./composite-pixel.ts";

export type SheetLoader = (file: string) => PNG;

function blitCell(frame: PNG, source: PNG, piece: ItemPiece, column: number, row: number): void {
  const targetLeft = piece.left + column * ART_TILE_PX;
  const targetTop = frame.height - piece.lift - piece.h + row * ART_TILE_PX;
  const sourceLeft = piece.sx + column * ART_TILE_PX;
  const sourceTop = piece.sy + row * ART_TILE_PX;
  const width = Math.min(ART_TILE_PX, piece.w - column * ART_TILE_PX);
  const height = Math.min(ART_TILE_PX, piece.h - row * ART_TILE_PX);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const s = ((sourceTop + y) * source.width + sourceLeft + x) * 4;
      compositeOver(
        frame.data,
        ((targetTop + y) * frame.width + targetLeft + x) * 4,
        source.data[s] as number,
        source.data[s + 1] as number,
        source.data[s + 2] as number,
        source.data[s + 3] as number,
      );
    }
}

function drawPiece(frame: PNG, source: PNG, piece: ItemPiece): void {
  const columns = Math.ceil(piece.w / ART_TILE_PX);
  const rows = Math.ceil(piece.h / ART_TILE_PX);
  const cells =
    piece.mask ??
    Array.from({ length: columns * rows }, (_, i) => [i % columns, Math.floor(i / columns)] as const);
  for (const [column, row] of cells) blitCell(frame, source, piece, column, row);
}

function scaleUp(art: PNG, factor: number): PNG {
  const out = new PNG({ width: art.width * factor, height: art.height * factor });
  for (let y = 0; y < out.height; y++)
    for (let x = 0; x < out.width; x++)
      art.data.copy(
        out.data,
        (y * out.width + x) * 4,
        (Math.floor(y / factor) * art.width + Math.floor(x / factor)) * 4,
        (Math.floor(y / factor) * art.width + Math.floor(x / factor)) * 4 + 4,
      );
  return out;
}

export function bakeItemSheet(kind: ItemKind, loadSheet: SheetLoader): PNG {
  const { w, h } = kind.frame;
  const art = new PNG({ width: w * kind.states.length, height: h });
  kind.states.forEach((state, column) => {
    const frame = new PNG({ width: w, height: h });
    for (const piece of state.pieces) drawPiece(frame, loadSheet(piece.file), piece);
    PNG.bitblt(frame, art, 0, 0, w, h, column * w, 0);
  });
  return scaleUp(art, ART_SCALE);
}
