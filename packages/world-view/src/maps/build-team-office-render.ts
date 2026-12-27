import { MOVABLE_BUILTIN_ITEM_KEYS } from "@xom/core/rules/item-placement";
import { TILE_PX } from "@xom/protocol/enums";
import { buildTeamOfficeItems, type TeamOfficeItemsExport } from "#src/maps/build-team-office-items.ts";
import {
  type DrawOp,
  EMPTY_TILE,
  OUTSIDE_COLOR,
  type RenderMap,
  type RenderZone,
  type SortedTileGrid,
  ART_TILE_PX as T,
  type TileGrid,
  type TileSpec,
} from "#src/maps/render-map.ts";
import {
  cellKey,
  type TeamOfficeWallsExport,
  type WallSortLines,
  wallSortLines,
} from "#src/maps/wall-sort-lines.ts";

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface LayoutZone extends Rect {
  key: string;
  title: string;
  mode: string;
  privacy: string;
}
interface LayoutArea {
  key: string;
  bounds: Rect;
}
interface LayoutDoor extends Rect {
  key: string;
}

export interface TeamOfficeLayout {
  size: readonly [number, number];
  walls: readonly string[];
  zones: readonly LayoutZone[];
  areas: readonly LayoutArea[];
  doors: readonly LayoutDoor[];
  spawns: readonly { x: number; y: number }[];
  void: readonly Rect[];
  tallWalls: readonly { x: number; y: number; w: number; extra: number }[];
  items?: readonly { item: string; tx: number; ty: number }[];
}

const PAD = 2;
const WHITE = "#fdfdfd";
const EDGE = "#3a3a50";
const SHADOW_COLOR = "#00000022";
const SHEET_COLOR = { walls: "#aeb4c8", borders: "#7c8098" } as const;
const CAP = 6;

const FLOOR = { tile: [10, 33], color: "#cfd2dc" } as const;
const ENTRANCE_FLOOR = { tile: [1, 5], color: "#d9c9a3" } as const;
const FLOOR_STYLE: Record<string, { tile: readonly [number, number]; color: string }> = {
  "area:event-hall": { tile: [13, 11], color: "#9c8f86" },
  "zone:meeting-a": { tile: [13, 33], color: "#bfe3d6" },
  "zone:meeting-b": { tile: [13, 33], color: "#bfe3d6" },
  "zone:pantry": { tile: [5, 3], color: "#efe3c8" },
  "zone:focus": { tile: [5, 3], color: "#efe3c8" },
};
const DOOR_FLOOR_RETREAT = ["door:pantry", "door:focus"];
const DOOR_FLOOR_OFF = ["door:event-hall"];
const ENTRANCE_KEY = "door:entrance";

const WALL_FACE = { top: 30, left: 11, mid: 12, right: 13, single: 14 };
const FACE_STYLE: Record<string, { row: number; dx: number }> = {
  "zone:meeting-a": { row: 34, dx: 0 },
  "zone:meeting-b": { row: 32, dx: 0 },
  "zone:pantry": { row: 12, dx: 11 },
  "zone:focus": { row: 12, dx: 11 },
  "area:event-hall": { row: 6, dx: 11 },
};
const BORDER: Record<string, readonly [number, number]> = {
  tl: [6, 6],
  top: [7, 6],
  tr: [8, 6],
  left: [6, 7],
  right: [8, 7],
  bl: [6, 8],
  bottom: [7, 8],
  br: [8, 8],
};
const SHADOW: Record<string, readonly [number, number]> = { tl: [6, 3], t: [7, 3], l: [6, 4], end: [8, 3] };

const inRect = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

class GridBuilder {
  private readonly tiles: TileSpec[] = [];
  private readonly index = new Map<string, number>();
  private readonly rows: number[][];

  constructor(
    w: number,
    h: number,
    private readonly pad: number,
  ) {
    this.rows = Array.from({ length: h + 2 * pad }, () => new Array<number>(w + 2 * pad).fill(EMPTY_TILE));
  }

  set(x: number, y: number, tile: TileSpec): void {
    const key = JSON.stringify(tile.ops);
    let i = this.index.get(key);
    if (i === undefined) {
      i = this.tiles.push(tile) - 1;
      this.index.set(key, i);
    }
    const row = this.rows[y + this.pad];
    if (!row || x + this.pad < 0 || x + this.pad >= row.length)
      throw new Error(`cell ${x},${y} is outside the padded map`);
    row[x + this.pad] = i;
  }

  build(): TileGrid {
    return { tiles: this.tiles, rows: this.rows };
  }
}

function wallColor(ops: readonly DrawOp[]): string {
  let color: string = SHEET_COLOR.walls;
  for (const op of ops) {
    if (op[0] === "blit") color = op[1] === "borders" ? SHEET_COLOR.borders : SHEET_COLOR.walls;
    else if (op[4] === T && op[5] === T) color = op[1];
  }
  return color;
}

interface OwnedOp {
  op: DrawOp;
  owner: string;
}

export type TeamOfficeExport = TeamOfficeItemsExport & TeamOfficeWallsExport;

function bakeWalls(
  ops: readonly OwnedOp[],
  lines: WallSortLines,
  w: number,
  h: number,
  pad: number,
): SortedTileGrid {
  const perCell = new Map<string, { x: number; y: number; ops: DrawOp[]; owners: Set<string> }>();
  for (const { op, owner } of ops) {
    const [dx, dy, dw, dh] = op[0] === "blit" ? [op[6], op[7], op[8], op[9]] : [op[2], op[3], op[4], op[5]];
    const cx = Math.floor(dx / T);
    const cy = Math.floor(dy / T);
    if (Math.floor((dx + dw - 1) / T) !== cx || Math.floor((dy + dh - 1) / T) !== cy)
      throw new Error(`wall op ${JSON.stringify(op)} spans more than one cell`);
    const local: DrawOp =
      op[0] === "blit"
        ? ["blit", op[1], op[2], op[3], op[4], op[5], dx - cx * T, dy - cy * T, op[8], op[9]]
        : ["fill", op[1], dx - cx * T, dy - cy * T, dw, dh];
    const key = cellKey(cx, cy);
    const entry = perCell.get(key) ?? { x: cx, y: cy, ops: [], owners: new Set<string>() };
    entry.ops.push(local);
    entry.owners.add(owner);
    perCell.set(key, entry);
  }
  const grid = new GridBuilder(w, h, pad);
  const sortY = Array.from({ length: h + 2 * pad }, () => new Array<number>(w + 2 * pad).fill(EMPTY_TILE));
  for (const { x, y, ops: cellOps, owners } of perCell.values()) {
    const cellLines = new Set(
      [...owners].map((owner) => {
        const line = lines.get(owner);
        if (line === undefined) throw new Error(`wall cell ${owner} has no sort line in the design export`);
        return line;
      }),
    );
    if (cellLines.size !== 1)
      throw new Error(`wall tile ${x},${y} mixes sort lines ${[...cellLines].join(" and ")}`);
    grid.set(x, y, { color: wallColor(cellOps), ops: cellOps });
    (sortY[y + pad] as number[])[x + pad] = [...cellLines][0] as number;
  }
  return { ...grid.build(), sortY };
}

export interface TeamOfficeCollision {
  hitbox: { w: number; h: number };
}

export function drawn<T extends TeamOfficeItemsExport>(layout: TeamOfficeLayout, exported: T): T {
  const movable = (layout.items ?? []).filter((i) => MOVABLE_BUILTIN_ITEM_KEYS.has(i.item));
  const isMovable = (item: T["items"][number]) =>
    item.interact.length > 0 &&
    movable.some(
      (m) => m.tx === Math.floor(item.at.x / TILE_PX) && m.ty === Math.ceil(item.at.y / TILE_PX) - 1,
    );
  return { ...exported, items: exported.items.filter((item) => !item.virtual && !isMovable(item)) };
}

export function buildTeamOfficeRender(
  layout: TeamOfficeLayout,
  collision: TeamOfficeCollision,
  exported: TeamOfficeExport,
): RenderMap {
  const [W, H] = layout.size;
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H;
  const isWall = (x: number, y: number) => inBounds(x, y) && layout.walls[y]?.[x] === "#";
  const isVoid = (x: number, y: number) => !inBounds(x, y) || layout.void.some((r) => inRect(r, x, y));
  const isPerimeter = (x: number, y: number) =>
    isWall(x, y) && [-1, 0, 1].some((dy) => [-1, 0, 1].some((dx) => (dx || dy) && isVoid(x + dx, y + dy)));
  const faced = (x: number, y: number) => isWall(x, y) && inBounds(x, y + 1) && !isWall(x, y + 1);
  const extraAt = (x: number, y: number) =>
    layout.tallWalls.find((r) => y === r.y && x >= r.x && x < r.x + r.w)?.extra ?? 0;
  const tallEdge = (x: number, y: number) =>
    layout.tallWalls.find((r) => y === r.y && (x === r.x || x === r.x + r.w - 1));
  const zoneAt = (x: number, y: number) =>
    layout.zones.find((z) => inRect(z, x, y))?.key ?? layout.areas.find((a) => inRect(a.bounds, x, y))?.key;

  const styleOf = (key: string | undefined) => (key === undefined ? undefined : FLOOR_STYLE[key]);
  const ownFloor = (x: number, y: number) =>
    styleOf(layout.zones.find((z) => inRect(z, x, y))?.key) ??
    styleOf(layout.areas.find((a) => inRect(a.bounds, x, y))?.key);
  const retreated = (x: number, y: number) =>
    layout.doors.some(
      (d) => DOOR_FLOOR_RETREAT.includes(d.key) && x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h + 1,
    );
  const inDoor = (x: number, y: number) =>
    layout.doors.some((d) => inRect(d, x, y) && !DOOR_FLOOR_OFF.includes(d.key));
  const floorAt = (x: number, y: number) =>
    retreated(x, y)
      ? FLOOR
      : (ownFloor(x, y) ??
        (inDoor(x, y)
          ? [
              [0, -1],
              [0, 1],
              [-1, 0],
              [1, 0],
            ]
              .map(([dx, dy]) => ownFloor(x + (dx ?? 0), y + (dy ?? 0)))
              .find(Boolean)
          : undefined) ??
        FLOOR);
  const entranceCells = new Set<string>();
  for (const d of layout.doors.filter((q) => q.key === ENTRANCE_KEY))
    for (let x = d.x; x < d.x + d.w; x++) for (let y = d.y; y <= d.y + 1; y++) entranceCells.add(`${x},${y}`);

  const shadowAt = (x: number, y: number): string | null => {
    const north = faced(x, y - 2);
    const west = isWall(x - 1, y) || faced(x - 1, y - 1);
    const cornerBehind = isWall(x - 1, y - 1) || faced(x - 1, y - 2);
    const key = north && west ? "tl" : north ? "t" : west ? "l" : cornerBehind ? "end" : null;
    return key && !faced(x, y - 1) ? key : null;
  };

  const floorGrid = new GridBuilder(W, H, PAD);
  const shadowGrid = new GridBuilder(W, H, PAD);
  const sheetTile = (sheet: "floors" | "shadows", col: number, row: number, color: string): TileSpec => ({
    color,
    ops: [["blit", sheet, col * T, row * T, T, T, 0, 0, T, T]],
  });
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (isWall(x, y) || isVoid(x, y)) continue;
      if (entranceCells.has(`${x},${y}`)) {
        floorGrid.set(
          x,
          y,
          sheetTile("floors", ENTRANCE_FLOOR.tile[0], ENTRANCE_FLOOR.tile[1], ENTRANCE_FLOOR.color),
        );
        continue;
      }
      const f = floorAt(x, y) as { tile: readonly [number, number]; color: string };
      floorGrid.set(x, y, sheetTile("floors", f.tile[0], f.tile[1], f.color));
      const s = shadowAt(x, y);
      const tile = s === null ? undefined : SHADOW[s];
      if (tile) shadowGrid.set(x, y, sheetTile("shadows", tile[0], tile[1], SHADOW_COLOR));
    }

  const ops: OwnedOp[] = [];
  let owner = "";
  const emit = (op: DrawOp) => ops.push({ op, owner });
  const cell = (sheet: "walls" | "borders", col: number, row: number, x: number, y: number) =>
    emit(["blit", sheet, col * T, row * T, T, T, x * T, y * T, T, T]);
  const fill = (color: string, x: number, y: number, w: number, h: number) =>
    emit(["fill", color, x, y, w, h]);
  const borderTile = (x: number, y: number) => {
    const col = isVoid(x - 1, y) ? "l" : isVoid(x + 1, y) ? "r" : "";
    const row = isVoid(x, y - 1) && !tallEdge(x, y) ? "t" : isVoid(x, y + 1) ? "b" : "";
    const name =
      row && col
        ? row + col
        : row
          ? row === "t"
            ? "top"
            : "bottom"
          : col === "l"
            ? "left"
            : col === "r"
              ? "right"
              : "top";
    return BORDER[name] as readonly [number, number];
  };
  const thickTop = (x: number, y: number) => {
    const X = x * T;
    const Y = y * T;
    fill(WHITE, X, Y, T, T);
    if (!isWall(x, y - 1)) fill(EDGE, X, Y, T, 1);
    if (!isWall(x, y + 1)) fill(EDGE, X, Y + T - 1, T, 1);
    for (const dx of [-1, 1]) {
      const edgeX = dx < 0 ? X : X + T - 1;
      if (!isWall(x + dx, y)) fill(EDGE, edgeX, Y, 1, T);
      else if (faced(x + dx, y)) {
        const from = extraAt(x + dx, y) ? 0 : CAP - 1;
        fill(EDGE, edgeX, Y + from, 1, T - from);
      }
    }
    for (const [dx, dy] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ] as const)
      if (isWall(x + dx, y) && isWall(x, y + dy) && !isWall(x + dx, y + dy))
        fill(EDGE, dx < 0 ? X : X + T - 1, dy < 0 ? Y : Y + T - 1, 1, 1);
  };

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      if (!isWall(x, y)) continue;
      owner = cellKey(x, y);
      if (faced(x, y)) {
        const style = [0, -1, 1].map((d) => FACE_STYLE[zoneAt(x + d, y + 1) ?? ""]).find(Boolean) ?? {
          row: WALL_FACE.top,
          dx: 0,
        };
        const l = isWall(x - 1, y);
        const r = isWall(x + 1, y);
        const col =
          style.dx +
          (!l && !r ? WALL_FACE.single : !l ? WALL_FACE.left : !r ? WALL_FACE.right : WALL_FACE.mid);
        const extra = extraAt(x, y);
        cell("walls", col, style.row, x, y - extra);
        for (let i = 1; i <= extra; i++)
          emit(["blit", "walls", col * T, style.row * T + T - 1, T, 1, x * T, (y - extra + i) * T, T, T]);
        cell("walls", col, style.row + 1, x, y + 1);
        continue;
      }
      if (isPerimeter(x, y)) {
        if (
          (isVoid(x, y - 1) && !isVoid(x - 1, y) && !isVoid(x + 1, y)) ||
          !(isVoid(x - 1, y) || isVoid(x + 1, y) || isVoid(x, y - 1) || isVoid(x, y + 1))
        )
          thickTop(x, y);
        if (tallEdge(x, y) && !(isVoid(x - 1, y) || isVoid(x + 1, y))) continue;
        const [col, row] = borderTile(x, y);
        cell("borders", col, row, x, y);
        if (isVoid(x, y - 1) && isWall(x, y + 1) && !isVoid(x - 1, y) && !isVoid(x + 1, y))
          fill(WHITE, x * T + 1, y * T + 5, T - 2, 1);
        continue;
      }
      thickTop(x, y);
    }
  for (const r of layout.tallWalls)
    for (const [x, side] of [
      [r.x, "left"],
      [r.x + r.w - 1, "right"],
    ] as const)
      for (let k = 1; k <= r.extra; k++) {
        owner = cellKey(x, r.y);
        const [col, row] = BORDER[k === r.extra ? (side === "left" ? "tl" : "tr") : side] as readonly [
          number,
          number,
        ];
        cell("borders", col, row, x, r.y - k);
      }

  const lines = wallSortLines(drawn(layout, exported));
  const walls = bakeWalls(ops, lines, W, H, PAD);
  const strip = (k: string) => k.slice(k.indexOf(":") + 1);
  const rect = (r: Rect) => ({ tx: r.x, ty: r.y, tw: r.w, th: r.h });
  return {
    mapKey: "team_office",
    width: W,
    height: H,
    pad: PAD,
    outside: OUTSIDE_COLOR,
    drawn: true,
    floor: floorGrid.build(),
    floorShadows: shadowGrid.build(),
    walls,
    ...buildTeamOfficeItems(layout, drawn(layout, exported), lines),
    zones: layout.zones.map((z) => ({
      mapKey: strip(z.key),
      name: z.title,
      privacy: z.privacy as RenderZone["privacy"],
      mode: z.mode as RenderZone["mode"],
      rect: rect(z),
    })),
    areas: layout.areas.map((a) => ({ areaKey: strip(a.key), bounds: rect(a.bounds) })),
    spawns: layout.spawns.map((s) => ({ tx: s.x, ty: s.y })),
    hitbox: { w: collision.hitbox.w, h: collision.hitbox.h },
  };
}
