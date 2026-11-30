/**
 * Pure geometry for collision shapes (spec/12-world.md §4.3a).
 * Item data stores shapes relative to the item bottom-left with x to the right and y UP.
 * The simulation works in map coordinates (origin top-left, y DOWN), so shapes are
 * placed once with {@link placeShape} and queried afterwards.
 */
import type { ColliderStates, CollisionShape } from "@xom/protocol/world";

/** Tolerance so that boxes exactly touching a shape edge do not count as overlapping. */
const TOUCH_EPS = 1e-9;

/** A rectangle in map coordinates: (x, y) is the TOP-left corner, y grows downward. */
export interface PlacedRect {
  type: "rect";
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A polygon in map coordinates. */
export interface PlacedPoly {
  type: "poly";
  points: readonly (readonly [number, number])[];
}

/** A circle in map coordinates; (x, y) is the center. */
export interface PlacedCircle {
  type: "circle";
  x: number;
  y: number;
  r: number;
}

/** A shape in map coordinates (origin top-left, y down). */
export type PlacedShape = PlacedRect | PlacedPoly | PlacedCircle;

/** Axis-aligned box in map coordinates. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Map position of an item bottom-left corner (origin top-left, y down). */
export interface ItemAnchor {
  x: number;
  y: number;
}

/** Places an item-local shape (x right, y up) at `at`: local (x, y) becomes map (at.x + x, at.y - y). */
export function placeShape(shape: CollisionShape, at: ItemAnchor): PlacedShape {
  switch (shape.type) {
    case "rect":
      // The local rect covers y..y+h upward, so its top edge in map coordinates is at.y - (y + h).
      return { type: "rect", x: at.x + shape.x, y: at.y - (shape.y + shape.h), w: shape.w, h: shape.h };
    case "poly":
      return { type: "poly", points: shape.points.map(([x, y]) => [at.x + x, at.y - y] as const) };
    case "circle":
      return { type: "circle", x: at.x + shape.x, y: at.y - shape.y, r: shape.r };
  }
}

/** Places every shape of a list; `undefined` gives an empty list. */
export function placeShapes(shapes: readonly CollisionShape[] | undefined, at: ItemAnchor): PlacedShape[] {
  return (shapes ?? []).map((s) => placeShape(s, at));
}

/** Shapes of one collider state: the state's own list, or `default` when the state has none. */
export function colliderShapes(
  colliders: ColliderStates,
  state: "default" | "open",
): readonly CollisionShape[] {
  return (state === "open" ? colliders.open : colliders.default) ?? colliders.default;
}

/** Bounding box of a placed shape. */
export function shapeBounds(shape: PlacedShape): Box {
  switch (shape.type) {
    case "rect":
      return { left: shape.x, top: shape.y, right: shape.x + shape.w, bottom: shape.y + shape.h };
    case "circle":
      return {
        left: shape.x - shape.r,
        top: shape.y - shape.r,
        right: shape.x + shape.r,
        bottom: shape.y + shape.r,
      };
    case "poly": {
      let left = Number.POSITIVE_INFINITY;
      let top = Number.POSITIVE_INFINITY;
      let right = Number.NEGATIVE_INFINITY;
      let bottom = Number.NEGATIVE_INFINITY;
      for (const [x, y] of shape.points) {
        left = Math.min(left, x);
        top = Math.min(top, y);
        right = Math.max(right, x);
        bottom = Math.max(bottom, y);
      }
      return { left, top, right, bottom };
    }
  }
}

/** Ray-casting point-in-polygon; works for concave polygons. */
function pointInPoly(points: readonly (readonly [number, number])[], px: number, py: number): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const [xi, yi] = points[i] as readonly [number, number];
    const [xj, yj] = points[j] as readonly [number, number];
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Whether the point (px, py) is inside the shape (edges count as inside for rect and circle). */
export function pointInShape(shape: PlacedShape, px: number, py: number): boolean {
  switch (shape.type) {
    case "rect":
      return px >= shape.x && px <= shape.x + shape.w && py >= shape.y && py <= shape.y + shape.h;
    case "circle":
      return Math.hypot(px - shape.x, py - shape.y) <= shape.r;
    case "poly":
      return pointInPoly(shape.points, px, py);
  }
}

/** Whether segment a-b passes through the OPEN interior of the box (Liang-Barsky with strict bounds). */
function segmentCrossesBoxInterior(ax: number, ay: number, bx: number, by: number, box: Box): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = bx - ax;
  const dy = by - ay;
  // Constraint p * t < q (strict interior, shrunk by the tolerance).
  const clip = (p: number, q: number): boolean => {
    const qq = q - TOUCH_EPS;
    if (p === 0) return qq > 0;
    const t = qq / p;
    if (p < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return (
    clip(-dx, ax - box.left) &&
    clip(dx, box.right - ax) &&
    clip(-dy, ay - box.top) &&
    clip(dy, box.bottom - ay) &&
    t0 < t1
  );
}

/** Whether the box and the shape share area. Touching edges only does NOT count. Concave polygons are supported. */
export function boxOverlapsShape(box: Box, shape: PlacedShape): boolean {
  switch (shape.type) {
    case "rect":
      return (
        box.left < shape.x + shape.w - TOUCH_EPS &&
        box.right > shape.x + TOUCH_EPS &&
        box.top < shape.y + shape.h - TOUCH_EPS &&
        box.bottom > shape.y + TOUCH_EPS
      );
    case "circle": {
      const cx = Math.min(Math.max(shape.x, box.left), box.right);
      const cy = Math.min(Math.max(shape.y, box.top), box.bottom);
      return Math.hypot(shape.x - cx, shape.y - cy) < shape.r - TOUCH_EPS;
    }
    case "poly": {
      const pts = shape.points;
      for (let i = 0; i < pts.length; i++) {
        const [ax, ay] = pts[i] as readonly [number, number];
        const [bx, by] = pts[(i + 1) % pts.length] as readonly [number, number];
        if (segmentCrossesBoxInterior(ax, ay, bx, by, box)) return true;
      }
      // No edge enters the box interior: the box is wholly inside or wholly outside the polygon.
      return pointInPoly(pts, (box.left + box.right) / 2, (box.top + box.bottom) / 2);
    }
  }
}
