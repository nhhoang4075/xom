/**
 * Schema của dữ liệu va chạm (collision) cho đồ vật và tường trên bản đồ.
 * Đơn vị là px thế giới (32 px mỗi ô). Toạ độ shape tính từ góc dưới-trái của đồ vật:
 * x sang phải, y hướng lên trên. Spec: spec/12-world.md §4.3a.
 */
import { z } from "zod";
import { named } from "#src/registry.ts";

/** Các loại hình học của shape. Thứ tự mảng không mang nghĩa. */
export const SHAPE_KINDS = ["rect", "poly", "circle"] as const;

/**
 * Tên các trạng thái đồ vật có collider riêng (ngoài `default`). Khai báo ở đây là một nơi duy nhất.
 * Trạng thái không có danh sách riêng thì dùng `default`.
 */
export const COLLIDER_STATES = ["open"] as const;
/** Kiểu tên trạng thái collider, ví dụ `"open"`. */
export type ColliderState = (typeof COLLIDER_STATES)[number];

/** Số thực hữu hạn (loại NaN và Infinity). */
const Coord = z.number().finite();

/** Hình chữ nhật: góc dưới-trái (x, y), rộng `w` và cao `h` (đều >= 0). */
export const RectShape = named(
  "RectShape",
  z.object({
    type: z.literal("rect"),
    x: Coord,
    y: Coord,
    w: Coord.nonnegative(),
    h: Coord.nonnegative(),
  }),
  "Hình chữ nhật va chạm, toạ độ px thế giới tính từ góc dưới-trái của đồ vật.",
);
/** Kiểu của {@link RectShape}. */
export type RectShape = z.output<typeof RectShape>;

/** Đa giác: danh sách đỉnh `[x, y]`, tối thiểu 3 đỉnh. */
export const PolyShape = named(
  "PolyShape",
  z.object({
    type: z.literal("poly"),
    points: z.array(z.tuple([Coord, Coord])).min(3),
  }),
  "Đa giác va chạm, tối thiểu 3 đỉnh.",
);
/** Kiểu của {@link PolyShape}. */
export type PolyShape = z.output<typeof PolyShape>;

/** Hình tròn: tâm (x, y) và bán kính `r` (> 0). */
export const CircleShape = named(
  "CircleShape",
  z.object({
    type: z.literal("circle"),
    x: Coord,
    y: Coord,
    r: Coord.positive(),
  }),
  "Hình tròn va chạm, (x, y) là tâm.",
);
/** Kiểu của {@link CircleShape}. */
export type CircleShape = z.output<typeof CircleShape>;

/** Một shape va chạm, phân biệt theo `type` (`rect`, `poly`, `circle`). */
export const CollisionShape = named(
  "CollisionShape",
  z.discriminatedUnion("type", [RectShape, PolyShape, CircleShape]),
  "Shape va chạm: hình chữ nhật, đa giác hoặc hình tròn.",
);
/** Kiểu của {@link CollisionShape}. */
export type CollisionShape = z.output<typeof CollisionShape>;

/** Danh sách shape của một trạng thái. */
const ShapeList = z.array(CollisionShape);

/** Ánh xạ tên trạng thái sang trường tuỳ chọn, dựng từ {@link COLLIDER_STATES}. */
const optionalStates = Object.fromEntries(COLLIDER_STATES.map((s) => [s, ShapeList.optional()])) as {
  [K in ColliderState]: z.ZodOptional<typeof ShapeList>;
};

/**
 * Collider theo trạng thái. `default` bắt buộc. Mỗi trạng thái khác là tuỳ chọn;
 * trạng thái thiếu danh sách riêng nghĩa là dùng `default`.
 */
export const ColliderStates = named(
  "ColliderStates",
  z.object({
    default: ShapeList,
    ...optionalStates,
  }),
  "Collider của đồ vật theo trạng thái; thiếu trạng thái thì dùng default.",
);
/** Kiểu của {@link ColliderStates}. */
export type ColliderStates = z.output<typeof ColliderStates>;

/**
 * Shape của một đồ vật. `sortY` bỏ trống nghĩa là sắp xếp tự động.
 * Trường lạ (ví dụ `door` trong dữ liệu thiết kế) bị bỏ qua khi parse.
 */
export const ItemShapes = named(
  "ItemShapes",
  z.object({
    sortY: Coord.optional(),
    colliders: ColliderStates,
    interact: ShapeList,
  }),
  "Shape va chạm và vùng tương tác của một đồ vật.",
);
/** Kiểu của {@link ItemShapes}. */
export type ItemShapes = z.output<typeof ItemShapes>;

/**
 * Toàn bộ dữ liệu va chạm của một bản thiết kế (file `design/collision.*.json`).
 * `hitbox` là kích thước hộp chân nhân vật và tốc độ; giá trị cụ thể do dữ liệu cung cấp.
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
  "Dữ liệu va chạm của bản đồ: hộp chân nhân vật, tường và đồ vật.",
);
/** Kiểu của {@link CollisionData}. */
export type CollisionData = z.output<typeof CollisionData>;
