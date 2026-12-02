import { z } from "zod";
import { named } from "#src/registry.ts";

export const SHAPE_KINDS = ["rect", "poly", "circle"] as const;

export const COLLIDER_STATES = ["open"] as const;
export type ColliderState = (typeof COLLIDER_STATES)[number];

const Coord = z.number().finite();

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
export type RectShape = z.output<typeof RectShape>;

export const PolyShape = named(
  "PolyShape",
  z.object({
    type: z.literal("poly"),
    points: z.array(z.tuple([Coord, Coord])).min(3),
  }),
  "Collision polygon with at least 3 vertices.",
);
export type PolyShape = z.output<typeof PolyShape>;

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
export type CircleShape = z.output<typeof CircleShape>;

export const CollisionShape = named(
  "CollisionShape",
  z.discriminatedUnion("type", [RectShape, PolyShape, CircleShape]),
  "Collision shape: rectangle, polygon or circle.",
);
export type CollisionShape = z.output<typeof CollisionShape>;

const ShapeList = z.array(CollisionShape);

const optionalStates = Object.fromEntries(COLLIDER_STATES.map((s) => [s, ShapeList.optional()])) as {
  [K in ColliderState]: z.ZodOptional<typeof ShapeList>;
};

export const ColliderStates = named(
  "ColliderStates",
  z.object({
    default: ShapeList,
    ...optionalStates,
  }),
  "Item collider per state; a missing state falls back to default.",
);
export type ColliderStates = z.output<typeof ColliderStates>;

export const INTERACT_TRIGGERS = ["auto", "press"] as const;

export const InteractTrigger = named(
  "InteractTrigger",
  z.enum(INTERACT_TRIGGERS),
  "How an interact area takes effect: auto (foot point inside) or press (inside plus an interact key).",
);
export type InteractTrigger = z.output<typeof InteractTrigger>;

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
export type ItemShapes = z.output<typeof ItemShapes>;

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
export type CollisionData = z.output<typeof CollisionData>;
