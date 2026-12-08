import type { DIRS } from "@xom/protocol/enums";
import { type Box, type PlacedShape, pointInShape } from "#src/sim/shapes.ts";

export const GROUND_ELEVATION = 0;

const SURFACE_SAMPLE_PX = 2;
const EDGE_EPS = 1e-9;

export type StairsUpperEnd = (typeof DIRS)[number];

export interface StairsRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MapStairs {
  stairsKey: string;
  rect: StairsRect;
  lower: number;
  upper: number;
  upperEnd: StairsUpperEnd;
}

export interface MapSurface {
  elevation: number;
  shape: PlacedShape;
}

type StairsEnd = "upper" | "lower";

export const joins = (s: MapStairs, elevation: number) => s.lower === elevation || s.upper === elevation;

const vertical = (s: MapStairs) => s.upperEnd === "up" || s.upperEnd === "down";

export function pointOnStairs(s: MapStairs, x: number, y: number): boolean {
  const r = s.rect;
  return x > r.x && x < r.x + r.w && y > r.y && y < r.y + r.h;
}

export function boxOverlapsStairs(s: MapStairs, box: Box): boolean {
  const r = s.rect;
  return (
    box.left < r.x + r.w - EDGE_EPS &&
    box.right > r.x + EDGE_EPS &&
    box.top < r.y + r.h - EDGE_EPS &&
    box.bottom > r.y + EDGE_EPS
  );
}

function sideBeyond(s: MapStairs, x: number, y: number): StairsUpperEnd | null {
  const r = s.rect;
  if (vertical(s)) {
    if (x <= r.x || x >= r.x + r.w) return null;
    if (y <= r.y) return "up";
    if (y >= r.y + r.h) return "down";
    return null;
  }
  if (y <= r.y || y >= r.y + r.h) return null;
  if (x <= r.x) return "left";
  if (x >= r.x + r.w) return "right";
  return null;
}

const OPPOSITE: Record<StairsUpperEnd, StairsUpperEnd> = {
  up: "down",
  down: "up",
  left: "right",
  right: "left",
};

function endBeyond(s: MapStairs, x: number, y: number): StairsEnd | null {
  const side = sideBeyond(s, x, y);
  if (side === s.upperEnd) return "upper";
  if (side === OPPOSITE[s.upperEnd]) return "lower";
  return null;
}

const entryEnd = (s: MapStairs, elevation: number): StairsEnd => (elevation === s.upper ? "upper" : "lower");
const endElevation = (s: MapStairs, end: StairsEnd) => (end === "upper" ? s.upper : s.lower);

export function elevationAfter(
  stairs: readonly MapStairs[],
  elevation: number,
  from: { x: number; y: number },
  to: { x: number; y: number },
): number {
  for (const s of stairs) {
    if (!joins(s, elevation) || !pointOnStairs(s, from.x, from.y) || pointOnStairs(s, to.x, to.y)) continue;
    const exit = endBeyond(s, to.x, to.y);
    if (exit !== null && exit !== entryEnd(s, elevation)) return endElevation(s, exit);
  }
  return elevation;
}

export interface StairsPart {
  box: Box;
  elevation: number;
}

function beyond(box: Box, s: MapStairs, side: StairsUpperEnd): Box | null {
  const r = s.rect;
  switch (side) {
    case "up":
      return box.top < r.y ? { ...box, bottom: Math.min(box.bottom, r.y) } : null;
    case "down":
      return box.bottom > r.y + r.h ? { ...box, top: Math.max(box.top, r.y + r.h) } : null;
    case "left":
      return box.left < r.x ? { ...box, right: Math.min(box.right, r.x) } : null;
    case "right":
      return box.right > r.x + r.w ? { ...box, left: Math.max(box.left, r.x + r.w) } : null;
  }
}

export function stairsParts(
  s: MapStairs,
  box: Box,
  x: number,
  y: number,
  elevation: number,
): StairsPart[] | null {
  const r = s.rect;
  const inside = vertical(s)
    ? box.left >= r.x - EDGE_EPS && box.right <= r.x + r.w + EDGE_EPS
    : box.top >= r.y - EDGE_EPS && box.bottom <= r.y + r.h + EDGE_EPS;
  if (!inside) return null;
  if (!pointOnStairs(s, x, y) && endBeyond(s, x, y) !== entryEnd(s, elevation)) return null;
  const parts: StairsPart[] = [];
  const upper = beyond(box, s, s.upperEnd);
  const lower = beyond(box, s, OPPOSITE[s.upperEnd]);
  if (upper) parts.push({ box: upper, elevation: s.upper });
  if (lower) parts.push({ box: lower, elevation: s.lower });
  return parts;
}

export function boxOnSurfaces(shapes: readonly PlacedShape[], box: Box): boolean {
  if (shapes.length === 0) return false;
  const covered = (x: number, y: number) => shapes.some((s) => pointInShape(s, x, y));
  const w = box.right - box.left;
  const h = box.bottom - box.top;
  const nx = Math.max(1, Math.ceil(w / SURFACE_SAMPLE_PX));
  const ny = Math.max(1, Math.ceil(h / SURFACE_SAMPLE_PX));
  for (let i = 0; i <= nx; i++) {
    const x = box.left + (w * i) / nx;
    if (!covered(x, box.top) || !covered(x, box.bottom)) return false;
  }
  for (let j = 1; j < ny; j++) {
    const y = box.top + (h * j) / ny;
    if (!covered(box.left, y) || !covered(box.right, y)) return false;
  }
  return true;
}

export function validateElevations(
  mapKey: string,
  surfaces: readonly MapSurface[],
  stairs: readonly MapStairs[],
): void {
  const whole = (n: number) => Number.isInteger(n) && n >= 0;
  for (const s of surfaces)
    if (!whole(s.elevation) || s.elevation === GROUND_ELEVATION)
      throw new Error(`map ${mapKey}: a surface must have an elevation above the ground`);
  for (const s of stairs) {
    if (!whole(s.lower) || !whole(s.upper) || s.lower >= s.upper)
      throw new Error(`map ${mapKey}: stairs ${s.stairsKey} must join a lower and a higher elevation`);
    if (s.rect.w <= 0 || s.rect.h <= 0) throw new Error(`map ${mapKey}: stairs ${s.stairsKey} has no area`);
  }
}
