import { type Box, placeShape, shapeBounds } from "@xom/core/sim";
import { TILE_PX } from "@xom/protocol/enums";
import type { CollisionShape } from "@xom/protocol/world";
import { boxesOverlap, footprintBottomY, sortLineY } from "#src/items/item-geometry.ts";
import {
  ART_SCALE,
  ART_TILE_PX,
  type ItemFootprint,
  type ItemGroup,
  type ItemKind,
  type ItemPiece,
  type ItemPlacement,
  type ItemShadow,
  type ItemState,
  type RenderItem,
} from "#src/maps/render-map.ts";
import { cellKey, type WallSortLines } from "#src/maps/wall-sort-lines.ts";

export interface ExportedPiece {
  f: string;
  sx?: number;
  sy?: number;
  w: number;
  h: number;
  m?: readonly (readonly [number, number])[];
  z?: number;
  door?: string;
  dx: number;
  dy: number;
}

export interface ExportedItem {
  key: string;
  virtual?: boolean;
  sortY?: number;
  elevation?: number;
  at: { x: number; y: number };
  pieces: readonly ExportedPiece[];
  colliders: { default: readonly CollisionShape[] };
  interact: readonly CollisionShape[];
}

export interface TeamOfficeItemsExport {
  items: readonly ExportedItem[];
}

export interface WallGrid {
  size: readonly [number, number];
  walls: readonly string[];
}

export interface BuiltItems {
  itemKinds: ItemKind[];
  items: RenderItem[];
}

const OPEN_FRAME_BY_DOOR_SHEET: Record<string, number> = {
  "animated_hospital_surgery_door.png": 5,
  "animated_door_glass_vertical_right.png": 3,
  "animated_door_sliding_glass.png": 5,
};
const EPS = 1e-6;
const SHADOW_HEIGHT_RATIO = 1 / 6;
const SHADOW_MIN_HEIGHT = 5;
const SHADOW_MAX_HEIGHT = 12;
const SHADOW_LIFT = 2;

const baseName = (file: string) => file.slice(file.lastIndexOf("/") + 1);

function bottomRow(entry: ExportedItem, piece: ExportedPiece): number {
  return Math.ceil((entry.at.y - piece.dy) / TILE_PX);
}

function drawOrdered(entry: ExportedItem): ExportedPiece[] {
  return entry.pieces
    .map((piece, index) => ({ piece, index }))
    .sort(
      (a, b) =>
        (a.piece.z ?? 0) - (b.piece.z ?? 0) ||
        bottomRow(entry, a.piece) - bottomRow(entry, b.piece) ||
        a.index - b.index,
    )
    .map(({ piece }) => piece);
}

function wholeArtPixels(worldPx: number): number {
  const art = worldPx / ART_SCALE;
  if (!Number.isInteger(art)) throw new Error(`piece offset ${worldPx} is not a whole number of art pixels`);
  return art;
}

function pieceOf(piece: ExportedPiece, sx = piece.sx ?? 0): ItemPiece {
  return {
    file: piece.f,
    sx,
    sy: piece.sy ?? 0,
    w: piece.w,
    h: piece.h,
    ...(piece.m ? { mask: piece.m } : {}),
    left: wholeArtPixels(piece.dx),
    lift: wholeArtPixels(piece.dy),
    layer: piece.z ?? 0,
  };
}

function openFrameOf(piece: ExportedPiece): number {
  const frame = OPEN_FRAME_BY_DOOR_SHEET[baseName(piece.f)];
  if (frame === undefined) throw new Error(`door sheet ${piece.f} has no known open frame`);
  return frame;
}

function openFrameSx(piece: ExportedPiece): number {
  return openFrameOf(piece) * piece.w;
}

function doorFramesOf(entry: ExportedItem): number | undefined {
  const frames = entry.pieces.filter((p) => p.door).map(openFrameOf);
  const [first] = frames;
  if (first === undefined) return undefined;
  if (frames.some((frame) => frame !== first))
    throw new Error(`door pieces of ${entry.key} open at different frames`);
  return first + 1;
}

function statesOf(entry: ExportedItem): ItemState[] {
  const ordered = drawOrdered(entry);
  const states: ItemState[] = [{ name: "default", pieces: ordered.map((p) => pieceOf(p)) }];
  if (ordered.some((p) => p.door))
    states.push({
      name: "open",
      pieces: ordered.map((p) => (p.door ? pieceOf(p, openFrameSx(p)) : pieceOf(p))),
    });
  return states;
}

function frameOf(states: readonly ItemState[]): { w: number; h: number } {
  const pieces = states.flatMap((s) => s.pieces);
  return {
    w: Math.max(...pieces.map((p) => p.left + p.w)),
    h: Math.max(...pieces.map((p) => p.lift + p.h)),
  };
}

function doorKeyOf(entry: ExportedItem): string | undefined {
  return entry.pieces.find((p) => p.door)?.door;
}

function kindsOf(entries: readonly ExportedItem[]): Map<string, ItemKind> {
  const kinds = new Map<string, ItemKind>();
  const doors = new Map<string, boolean>();
  for (const entry of entries) {
    const states = statesOf(entry);
    const doorFrames = doorFramesOf(entry);
    const known = kinds.get(entry.key);
    const isDoor = doorKeyOf(entry) !== undefined;
    if (!known) {
      kinds.set(entry.key, {
        key: entry.key,
        frame: frameOf(states),
        states,
        ...(doorFrames === undefined ? {} : { doorFrames }),
      });
      doors.set(entry.key, isDoor);
      continue;
    }
    if (
      JSON.stringify(known.states) !== JSON.stringify(states) ||
      known.doorFrames !== doorFrames ||
      doors.get(entry.key) !== isDoor
    )
      throw new Error(`item ${entry.key} is placed twice with different sprites`);
  }
  return kinds;
}

function colliderBounds(entry: ExportedItem): Box | undefined {
  const boxes = entry.colliders.default.map((s) => shapeBounds(placeShape(s, entry.at)));
  if (boxes.length === 0) return undefined;
  return {
    left: Math.min(...boxes.map((b) => b.left)),
    right: Math.max(...boxes.map((b) => b.right)),
    top: Math.min(...boxes.map((b) => b.top)),
    bottom: Math.max(...boxes.map((b) => b.bottom)),
  };
}

function shadowOf(entry: ExportedItem, placement: ItemPlacement): ItemShadow | undefined {
  const bounds = colliderBounds(entry);
  if (!bounds || placement === "wall" || doorKeyOf(entry) !== undefined) return undefined;
  const w = bounds.right - bounds.left;
  const h = Math.round(Math.min(SHADOW_MAX_HEIGHT, Math.max(SHADOW_MIN_HEIGHT, w * SHADOW_HEIGHT_RATIO)));
  return { x: (bounds.left + bounds.right) / 2, y: bounds.bottom - SHADOW_LIFT, w, h };
}

function footprintOf(entry: ExportedItem, frame: { w: number; h: number }): ItemFootprint {
  const bounds = colliderBounds(entry) ?? {
    left: entry.at.x,
    right: entry.at.x + frame.w * ART_SCALE,
    top: entry.at.y - 1,
    bottom: entry.at.y,
  };
  const tx = Math.floor(bounds.left / TILE_PX);
  const tx1 = Math.floor((bounds.right - EPS) / TILE_PX);
  const ty = Math.floor((bounds.bottom - EPS) / TILE_PX);
  const ty0 = Math.floor(bounds.top / TILE_PX);
  return { tx, ty, tw: tx1 - tx + 1, th: ty - ty0 + 1 };
}

function wallProbe(layout: WallGrid, lines: WallSortLines) {
  const [width, height] = layout.size;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height;
  const isWall = (x: number, y: number) => inBounds(x, y) && layout.walls[y]?.[x] === "#";
  const faceBody = (x: number, y: number) => inBounds(x, y) && !isWall(x, y) && isWall(x, y - 1);
  const owner = (x: number, y: number) => (isWall(x, y) ? [x, y] : faceBody(x, y) ? [x, y - 1] : undefined);
  return {
    onWall: (x: number, y: number) => owner(x, y) !== undefined,
    lineAt: (x: number, y: number): number | undefined => {
      const cell = owner(x, y);
      return cell && lines.get(cellKey(cell[0] as number, cell[1] as number));
    },
  };
}

function footCells(entry: ExportedItem, piece: ExportedPiece): [number, number][] {
  const columns = Math.ceil(piece.w / ART_TILE_PX);
  const rows = Math.ceil(piece.h / ART_TILE_PX);
  const tx = Math.floor((entry.at.x + piece.dx) / TILE_PX);
  const firstRow = bottomRow(entry, piece) - rows;
  const cells =
    piece.m ??
    Array.from({ length: columns * rows }, (_, i) => [i % columns, Math.floor(i / columns)] as const);
  const lowest = new Map<number, number>();
  for (const [column, row] of cells) lowest.set(column, Math.max(lowest.get(column) ?? row, row));
  return [...lowest].map(([column, row]) => [tx + column, firstRow + row]);
}

function placementOf(entry: ExportedItem, onWall: (x: number, y: number) => boolean): ItemPlacement {
  if (doorKeyOf(entry) !== undefined) return "floor";
  const hung = entry.pieces.every((p) => footCells(entry, p).some(([x, y]) => onWall(x, y)));
  return hung ? "wall" : "floor";
}

function groupOf(placement: ItemPlacement): ItemGroup {
  return placement === "wall" ? "wall-decor" : "sorted";
}

function wallLineOf(
  entry: ExportedItem,
  lineAt: (x: number, y: number) => number | undefined,
): number | undefined {
  const lines = entry.pieces.flatMap((piece) => footCells(entry, piece).map(([x, y]) => lineAt(x, y)));
  const known = lines.filter((line): line is number => line !== undefined);
  return known.length === 0 ? undefined : Math.max(...known);
}

function boxOf(item: RenderItem, frame: { w: number; h: number }): Box {
  return {
    left: item.x,
    right: item.x + frame.w * ART_SCALE,
    top: item.y - frame.h * ART_SCALE,
    bottom: item.y,
  };
}

function liftAboveCarriers(items: RenderItem[], kinds: Map<string, ItemKind>): RenderItem[] {
  const frameOfItem = (item: RenderItem) => (kinds.get(item.key) as ItemKind).frame;
  const sortYs = new Map(items.map((item) => [item, item.sortY]));
  const byLayer = [...items].filter((i) => i.layer > 0).sort((a, b) => a.layer - b.layer);
  for (const item of byLayer) {
    const carriers = items.filter(
      (other) =>
        other.layer < item.layer &&
        boxesOverlap(boxOf(other, frameOfItem(other)), boxOf(item, frameOfItem(item))),
    );
    sortYs.set(item, Math.max(...[item, ...carriers].map((i) => sortYs.get(i) as number)));
  }
  return items.map((item) => ({ ...item, sortY: sortYs.get(item) as number }));
}

export function buildTeamOfficeItems(
  layout: WallGrid,
  exported: TeamOfficeItemsExport,
  wallLines: WallSortLines = new Map(),
): BuiltItems {
  const kinds = kindsOf(exported.items);
  const { onWall, lineAt } = wallProbe(layout, wallLines);
  const items = exported.items.map((entry): RenderItem => {
    const kind = kinds.get(entry.key) as ItemKind;
    const footprint = footprintOf(entry, kind.frame);
    const placement = placementOf(entry, onWall);
    const doorKey = doorKeyOf(entry);
    const shadow = shadowOf(entry, placement);
    const wallSortY = placement === "wall" ? wallLineOf(entry, lineAt) : undefined;
    return {
      key: entry.key,
      x: entry.at.x,
      y: entry.at.y,
      footprint,
      placement,
      group: groupOf(placement),
      sortY: entry.sortY === undefined ? footprintBottomY(footprint) : sortLineY(entry.at.y, entry.sortY),
      ...(wallSortY === undefined ? {} : { wallSortY }),
      layer: Math.max(...entry.pieces.map((p) => p.z ?? 0)),
      ...(entry.elevation ? { elevation: entry.elevation } : {}),
      ...(shadow ? { shadow } : {}),
      ...(doorKey === undefined ? {} : { doorKey }),
    };
  });
  return { itemKinds: [...kinds.values()], items: liftAboveCarriers(items, kinds) };
}
