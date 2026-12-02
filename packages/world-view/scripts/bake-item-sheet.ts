import { PNG } from "pngjs";
import {
  ART_SCALE,
  ART_TILE_PX,
  type ItemKind,
  type ItemPiece,
  type ItemState,
  itemFrameCount,
} from "#src/maps/render-map.ts";
import { compositeOver } from "./composite-pixel.ts";
import { scalePng } from "./scale-png.ts";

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

function statePieces(kind: ItemKind, name: ItemState["name"]): readonly ItemPiece[] {
  const state = kind.states.find((s) => s.name === name);
  if (!state) throw new Error(`item ${kind.key} has no ${name} state`);
  return state.pieces;
}

function doorFramePieces(kind: ItemKind, doorFrames: number, column: number): readonly ItemPiece[] {
  const closed = statePieces(kind, "default");
  const open = statePieces(kind, "open");
  return closed.map((piece, index) => {
    const opened = open[index] as ItemPiece;
    if (opened.sx === piece.sx) return piece;
    if (opened.sx !== piece.sx + (doorFrames - 1) * piece.w)
      throw new Error(
        `item ${kind.key}: the open piece is not ${doorFrames - 1} frames after the closed one`,
      );
    return { ...piece, sx: piece.sx + column * piece.w };
  });
}

function columnPieces(kind: ItemKind, column: number): readonly ItemPiece[] {
  if (kind.doorFrames !== undefined) return doorFramePieces(kind, kind.doorFrames, column);
  return (kind.states[column] as ItemState).pieces;
}

export function bakeItemSheet(kind: ItemKind, loadSheet: SheetLoader): PNG {
  const { w, h } = kind.frame;
  const columns = itemFrameCount(kind);
  const art = new PNG({ width: w * columns, height: h });
  for (let column = 0; column < columns; column++) {
    const frame = new PNG({ width: w, height: h });
    for (const piece of columnPieces(kind, column)) drawPiece(frame, loadSheet(piece.file), piece);
    PNG.bitblt(frame, art, 0, 0, w, h, column * w, 0);
  }
  return scalePng(art, ART_SCALE);
}
