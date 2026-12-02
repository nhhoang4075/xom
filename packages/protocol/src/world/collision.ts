/**
 * Schemas for collision data of items and walls on the map.
 * Units are world px (32 px per tile). Shape coordinates are relative to the bottom-left of the item:
 * x to the right, y up. Spec: spec/12-world.md §4.3a.
 */
import { z } from "zod";
import { named } from "#src/registry.ts";

/** Shape geometry kinds. Array order carries no meaning. */
export const SHAPE_KINDS = ["rect", "poly", "circle"] as const;

/**
 * Item states that may have their own collider (besides `default`). The single registration point.
 * A state without its own list uses `default`.
 */
export const COLLIDER_STATES = ["open"] as const;
/** Collider state name, for example `"open"`. */
export type ColliderState = (typeof COLLIDER_STATES)[number];

/** Finite number (rejects NaN and Infinity). */
const Coord = z.number().finite();

/** Rectangle: bottom-left corner (x, y), width `w` and height `h` (both >= 0). */
export const RectShape = named(
  "RectShape",
  z.object({
    type: z.literal("rect"),
    x: Coord,
    y: Coord,
    w: Coord.nonnegative(),
    h: Coord.nonnegative(),
  }),
  "Collision rectangle in world px, relative to the item bottom-left.",
);
/** Type of {@link RectShape}. */
export type RectShape = z.output<typeof RectShape>;

/** Polygon: list of `[x, y]` vertices, at least 3. */
export const PolyShape = named(
  "PolyShape",
  z.object({
    type: z.literal("poly"),
    points: z.array(z.tuple([Coord, Coord])).min(3),
  }),
  "Collision polygon with at least 3 vertices.",
);
/** Type of {@link PolyShape}. */
export type PolyShape = z.output<typeof PolyShape>;

/** Circle: center (x, y) and radius `r` (> 0). */
export const CircleShape = named(
  "CircleShape",
  z.object({
    type: z.literal("circle"),
    x: Coord,
    y: Coord,
    r: Coord.positive(),
  }),
  "Collision circle; (x, y) is the center.",
);
/** Type of {@link CircleShape}. */
export type CircleShape = z.output<typeof CircleShape>;

/** One collision shape, discriminated by `type` (`rect`, `poly`, `circle`). */
export const CollisionShape = named(
  "CollisionShape",
  z.discriminatedUnion("type", [RectShape, PolyShape, CircleShape]),
  "Collision shape: rectangle, polygon or circle.",
);
/** Type of {@link CollisionShape}. */
export type CollisionShape = z.output<typeof CollisionShape>;

/** Shapes of one state. */
const ShapeList = z.array(CollisionShape);

/** Optional fields per state name, built from {@link COLLIDER_STATES}. */
const optionalStates = Object.fromEntries(COLLIDER_STATES.map((s) => [s, ShapeList.optional()])) as {
  [K in ColliderState]: z.ZodOptional<typeof ShapeList>;
};

/**
 * Collider per state. `default` is required. Every other state is optional;
 * a state without its own list means "use `default`".
 */
export const ColliderStates = named(
  "ColliderStates",
  z.object({
    default: ShapeList,
    ...optionalStates,
  }),
  "Item collider per state; a missing state falls back to default.",
);
/** Type of {@link ColliderStates}. */
export type ColliderStates = z.output<typeof ColliderStates>;

/** How an interact area takes effect: `auto` when the foot point is inside, `press` also needs an interact key. */
export const INTERACT_TRIGGERS = ["auto", "press"] as const;

/** Trigger kind of an item's interact areas. Spec: spec/12-world.md §4.3a. */
export const InteractTrigger = named(
  "InteractTrigger",
  z.enum(INTERACT_TRIGGERS),
  "How an interact area takes effect: auto (foot point inside) or press (inside plus an interact key).",
);
/** Type of {@link InteractTrigger}. */
export type InteractTrigger = z.output<typeof InteractTrigger>;

/**
 * Shapes of one item. A missing `sortY` means automatic depth sorting; a missing `trigger` means `auto`.
 * Unknown keys (for example `door` in design data) are stripped when parsing.
 */
export const ItemShapes = named(
  "ItemShapes",
  z.object({
    sortY: Coord.optional(),
    colliders: ColliderStates,
    interact: ShapeList,
    trigger: InteractTrigger.default("auto"),
  }),
  "Collision shapes and interaction areas of one item.",
);
/** Type of {@link ItemShapes}. */
export type ItemShapes = z.output<typeof ItemShapes>;

/**
 * All collision data of one design (file `design/collision.*.json`).
 * `hitbox` is the character foot box size and speed; the values come from the data.
 */
export const CollisionData = named(
  "CollisionData",
  z.object({
    schemaVersion: z.literal(1),
    hitbox: z.object({
      w: Coord.positive(),
      h: Coord.positive(),
      speed: Coord.positive(),
    }),
    walls: z.record(z.string(), ColliderStates),
    items: z.record(z.string(), ItemShapes),
  }),
  "Collision data of a map: character foot box, walls and items.",
);
/** Type of {@link CollisionData}. */
export type CollisionData = z.output<typeof CollisionData>;
