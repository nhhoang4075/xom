import { MOVABLE_BUILTIN_ITEM_KEYS } from "#src/rules/item-placement.ts";

type Pt = [number, number];

interface DesignShape {
  type: "rect" | "poly" | "circle";
  x?: number;
  y?: number;
  w?: number;
  h?: number;
  r?: number;
  points?: Pt[];
}

interface DesignRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

interface DesignPiece {
  door?: string;
}

interface DesignWallKind {
  key: string;
  colliders: { default: DesignShape[] };
  cells: { x: number; y: number }[];
}

interface DesignItem {
  key: string;
  at: { x: number; y: number };
  colliders: { default: DesignShape[]; open?: DesignShape[] };
  interact: DesignShape[];
  pieces: DesignPiece[];
  elevation?: number;
}

interface DesignSurface {
  elevation: number;
  shape:
    | { type: "rect"; x: number; y: number; w: number; h: number }
    | { type: "poly"; points: [number, number][] };
  blocksGround?: boolean;
}

export interface DesignExport {
  hitbox: { w: number; h: number; speed: number };
  walls: DesignWallKind[];
  items: DesignItem[];
  surfaces?: DesignSurface[];
}

export interface DesignLayout {
  size: [number, number];
  void: DesignRect[];
  doors: (DesignRect & { key: string })[];
  areas: { key: string; bounds: DesignRect; gate: DesignRect }[];
  zones: (DesignRect & { key: string })[];
  spawns: { x: number; y: number }[];
  items?: { item: string; tx: number; ty: number }[];
}

interface DesignObject {
  door: string | null;
  bounds: [number, number, number, number];
  closed: Pt[][];
  open: Pt[][] | null;
  interact: Pt[][];
}

const CIRCLE_SIDES = 48;
const TILE = 32;

function pointInPoly(px: number, py: number, poly: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i] as Pt;
    const [xj, yj] = poly[j] as Pt;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function segmentsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt) =>
    Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
}

function boxTouchesPoly(box: [number, number, number, number], poly: Pt[]): boolean {
  const [x0, y0, x1, y1] = box;
  const corners: Pt[] = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  if (poly.some(([x, y]) => x > x0 && x < x1 && y > y0 && y < y1)) return true;
  if (corners.some(([x, y]) => pointInPoly(x, y, poly)) || pointInPoly((x0 + x1) / 2, (y0 + y1) / 2, poly))
    return true;
  for (let i = 0; i < 4; i++)
    for (let j = 0; j < poly.length; j++)
      if (
        segmentsCross(
          corners[i] as Pt,
          corners[(i + 1) % 4] as Pt,
          poly[j] as Pt,
          poly[(j + 1) % poly.length] as Pt,
        )
      )
        return true;
  return false;
}

function polygonOf(shape: DesignShape, ax: number, ay: number): Pt[] {
  if (shape.type === "circle") {
    const cx = ax + (shape.x as number);
    const cy = ay - (shape.y as number);
    const r = shape.r as number;
    return Array.from({ length: CIRCLE_SIDES }, (_, i) => [
      cx + r * Math.cos((i / CIRCLE_SIDES) * Math.PI * 2),
      cy + r * Math.sin((i / CIRCLE_SIDES) * Math.PI * 2),
    ]);
  }
  if (shape.type === "rect") {
    const left = ax + (shape.x as number);
    const right = left + (shape.w as number);
    const bottom = ay - (shape.y as number);
    const top = bottom - (shape.h as number);
    return [
      [left, top],
      [right, top],
      [right, bottom],
      [left, bottom],
    ];
  }
  return (shape.points as Pt[]).map(([x, y]) => [ax + x, ay - y]);
}

export class DesignCollision {
  readonly doors: string[];
  readonly hitbox: { w: number; h: number; speed: number };
  private readonly objects: DesignObject[] = [];

  constructor(
    private readonly layout: DesignLayout,
    exported: DesignExport,
  ) {
    this.hitbox = exported.hitbox;
    const add = (
      at: { x: number; y: number },
      colliders: { default: DesignShape[]; open?: DesignShape[] },
      interact: DesignShape[],
      door: string | null,
    ) => {
      const closed = colliders.default.map((s) => polygonOf(s, at.x, at.y));
      const open = colliders.open ? colliders.open.map((s) => polygonOf(s, at.x, at.y)) : null;
      const interactPolys = interact.map((s) => polygonOf(s, at.x, at.y));
      const points = [...closed, ...(open ?? [])].flat();
      const bounds: [number, number, number, number] = points.length
        ? [
            Math.min(...points.map((p) => p[0])),
            Math.min(...points.map((p) => p[1])),
            Math.max(...points.map((p) => p[0])),
            Math.max(...points.map((p) => p[1])),
          ]
        : [0, 0, 0, 0];
      this.objects.push({ door, bounds, closed, open, interact: interactPolys });
    };
    for (const wall of exported.walls)
      for (const cell of wall.cells) add({ x: cell.x, y: cell.y }, wall.colliders, [], null);
    for (const item of exported.items)
      if (!item.elevation)
        add(item.at, item.colliders, item.interact, item.pieces.find((p) => p.door)?.door ?? null);
    for (const surface of exported.surfaces ?? []) {
      if (!surface.blocksGround) continue;
      const shape = surface.shape;
      const ring: Pt[] =
        shape.type === "rect"
          ? [
              [shape.x, shape.y],
              [shape.x + shape.w, shape.y],
              [shape.x + shape.w, shape.y + shape.h],
              [shape.x, shape.y + shape.h],
            ]
          : shape.points;
      const xs = ring.map((q) => q[0]);
      const ys = ring.map((q) => q[1]);
      this.objects.push({
        door: null,
        bounds: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)],
        closed: [ring],
        open: null,
        interact: [],
      });
    }
    this.doors = [...new Set(this.objects.map((o) => o.door).filter((d): d is string => d !== null))];
  }

  blocked(x: number, y: number, doorOpen: (doorKey: string) => boolean, inset = 0): boolean {
    const box: [number, number, number, number] = [
      x - this.hitbox.w / 2 + inset,
      y - this.hitbox.h + inset,
      x + this.hitbox.w / 2 - inset,
      y - inset,
    ];
    for (let ty = Math.floor(box[1] / TILE); ty <= Math.floor((box[3] - 1e-6) / TILE); ty++)
      for (let tx = Math.floor(box[0] / TILE); tx <= Math.floor((box[2] - 1e-6) / TILE); tx++)
        if (this.isVoid(tx, ty)) return true;
    for (const o of this.objects) {
      const b = o.bounds;
      if (b[2] <= box[0] - 1 || b[0] >= box[2] + 1 || b[3] <= box[1] - 1 || b[1] >= box[3] + 1) continue;
      const open = o.open !== null && o.door !== null && doorOpen(o.door);
      for (const poly of open ? (o.open as Pt[][]) : o.closed) if (boxTouchesPoly(box, poly)) return true;
    }
    return false;
  }

  opensDoor(doorKey: string, x: number, y: number): boolean {
    return this.objects.some(
      (o) => o.door === doorKey && o.interact.some((poly) => pointInPoly(x, y - 1, poly)),
    );
  }

  blockedNearDoors(x: number, y: number): boolean {
    return this.blocked(x, y, (key) => this.opensDoor(key, x, y));
  }

  private isVoid(tx: number, ty: number): boolean {
    const [w, h] = this.layout.size;
    if (tx < 0 || ty < 0 || tx >= w || ty >= h) return true;
    return this.layout.void.some((r) => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h);
  }
}

export async function loadDesignCollision(): Promise<{
  design: DesignCollision;
  layout: DesignLayout;
  exported: DesignExport;
}> {
  const dir = `${import.meta.dir}/../../../../../design`;
  const layout = (await Bun.file(`${dir}/world-layout.team_office.compact.json`).json()) as DesignLayout;
  const raw = (await Bun.file(`${dir}/collision-export.team_office.json`).json()) as DesignExport;
  const movable = (layout.items ?? []).filter((item) => MOVABLE_BUILTIN_ITEM_KEYS.has(item.item));
  const exported = {
    ...raw,
    items: raw.items.filter(
      (item) =>
        item.interact.length === 0 ||
        !movable.some(
          (m) => m.tx === Math.floor(item.at.x / TILE) && m.ty === Math.ceil(item.at.y / TILE) - 1,
        ),
    ),
  };
  return { design: new DesignCollision(layout, exported), layout, exported };
}
