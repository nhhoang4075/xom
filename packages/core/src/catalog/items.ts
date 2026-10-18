/**
 * Catalog đồ vật `furniture`. Nguồn sự thật để seed bảng `items` (packages/db).
 * `itemKey` ổn định mãi mãi: không đổi, không tái sử dụng; muốn bỏ món thì đặt `retired: true`.
 * Giá có ghi "(đề xuất)" trong spec/02-domain.md §7; cân bằng lại sau beta.
 *
 * Import enum bằng `import type` theo đường dẫn tương đối tới file hằng của protocol:
 * kiểu bị xoá khi build nên core vẫn 0 dependency runtime và không cần khai báo @xom/protocol.
 */
import type { ITEM_FUNCTIONS, ITEM_KINDS } from "../../../protocol/src/enums.ts";

export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemFunction = (typeof ITEM_FUNCTIONS)[number];
export type Priority = "P0" | "P1" | "P2";
/** `floor`: đặt trên sàn; `wall`: treo lên mép tường trên của ô. */
export type ItemPlacement = "floor" | "wall";

/** Phần chung với catalog wearable (`catalog/wearables.ts`). */
export interface CatalogItemBase {
  itemKey: string;
  kind: ItemKind;
  /** Tên hiện trên giao diện (tiếng Việt). */
  name: string;
  /** Giá Xu; `null` = không bán (chỉ có sẵn từ template). */
  price: number | null;
  priority: Priority;
  retired?: boolean;
}

export interface FurnitureItem extends CatalogItemBase {
  kind: "furniture";
  /** `null` = đồ trang trí. */
  function: ItemFunction | null;
  /** Kích thước chiếm chỗ, theo ô (1 ô = 32 px). */
  footprint: { w: number; h: number };
  placement: ItemPlacement;
  /** Avatar đi qua được (thảm). */
  walkable: boolean;
  /** Cấp xóm tối thiểu để mua. */
  minSpaceLevel: 1 | 2 | 3 | 4;
  /** Điểm tiện ích (sao xóm). Theo `function`, mỗi function chỉ tính một lần. */
  utility: number;
  /** Điểm cảnh quan (sao xóm). Mỗi itemKey tính tối đa 3 bản. */
  scenery: number;
  /** Template đặt sẵn món này (`space_items.builtin = true`). */
  builtin: boolean;
  /** Xoá/cất vào kho được không. Tủ tài liệu và tấm lịch: không. */
  removable: boolean;
  /** Chỉ đặt được bên trong một zone. */
  zoneOnly: boolean;
  limit: { perSpace?: number; perZone?: number };
  /** Giá nâng cấp lên cấp 2, 3… (kệ tài liệu). */
  upgradePrices?: number[];
  /** Phí chạy theo giờ trừ từ quỹ (máy quay). */
  hourlyPrice?: number;
}

export const FURNITURE_ITEMS: readonly FurnitureItem[] = [
  // --- Có sẵn từ template ---------------------------------------------
  {
    itemKey: "whiteboard",
    kind: "furniture",
    name: "Bảng trắng",
    function: "whiteboard",
    price: 100,
    footprint: { w: 2, h: 1 },
    placement: "wall",
    walkable: false,
    minSpaceLevel: 1,
    utility: 3,
    scenery: 0,
    builtin: true,
    removable: true,
    zoneOnly: false,
    limit: {},
    priority: "P0",
  },
  {
    itemKey: "note_board",
    kind: "furniture",
    name: "Bảng ghi chú",
    function: "note_board",
    price: 60,
    footprint: { w: 1, h: 1 },
    placement: "wall",
    walkable: false,
    minSpaceLevel: 1,
    utility: 2,
    scenery: 0,
    builtin: true,
    removable: true,
    zoneOnly: false,
    limit: { perZone: 2 },
    priority: "P0",
  },
  {
    itemKey: "cabinet",
    kind: "furniture",
    name: "Tủ tài liệu",
    function: "cabinet",
    price: null,
    footprint: { w: 2, h: 1 },
    placement: "floor",
    walkable: false,
    minSpaceLevel: 1,
    utility: 3,
    scenery: 0,
    builtin: true,
    removable: false,
    zoneOnly: false,
    limit: { perSpace: 1 },
    priority: "P0",
  },
  {
    itemKey: "calendar",
    kind: "furniture",
    name: "Tấm lịch",
    function: "calendar",
    price: null,
    footprint: { w: 1, h: 1 },
    placement: "wall",
    walkable: false,
    minSpaceLevel: 1,
    utility: 2,
    scenery: 0,
    builtin: true,
    removable: false,
    zoneOnly: false,
    limit: { perSpace: 1 },
    priority: "P1",
  },
  // --- Đồ chức năng mua bằng quỹ ----------------------------------------
  {
    itemKey: "shelf",
    kind: "furniture",
    name: "Kệ tài liệu",
    function: "shelf",
    price: 150,
    upgradePrices: [300, 600],
    footprint: { w: 2, h: 1 },
    placement: "floor",
    walkable: false,
    minSpaceLevel: 1,
    utility: 4,
    scenery: 1,
    builtin: false,
    removable: true,
    zoneOnly: true,
    limit: { perZone: 1 },
    priority: "P0",
  },
  {
    itemKey: "radio",
    kind: "furniture",
    name: "Radio lofi",
    function: "radio",
    price: 120,
    footprint: { w: 1, h: 1 },
    placement: "floor",
    walkable: false,
    minSpaceLevel: 1,
    utility: 4,
    scenery: 1,
    builtin: false,
    removable: true,
    zoneOnly: false,
    limit: { perZone: 1 },
    priority: "P1",
  },
  {
    itemKey: "fame_board",
    kind: "furniture",
    name: "Bảng danh vọng",
    function: "fame_board",
    price: 250,
    footprint: { w: 2, h: 1 },
    placement: "wall",
    walkable: false,
    minSpaceLevel: 1,
    utility: 3,
    scenery: 2,
    builtin: false,
    removable: true,
    zoneOnly: false,
    limit: { perSpace: 1 },
    priority: "P1",
  },
  {
    itemKey: "projector",
    kind: "furniture",
    name: "Máy chiếu",
    function: "projector",
    price: 300,
    footprint: { w: 3, h: 1 },
    placement: "wall",
    walkable: false,
    minSpaceLevel: 1,
    utility: 6,
    scenery: 0,
    builtin: false,
    removable: true,
    zoneOnly: true,
    limit: { perZone: 1 },
    priority: "P1",
  },
  {
    itemKey: "mascot_cat",
    kind: "furniture",
    name: "Mèo xóm",
    function: "mascot",
    price: 400,
    footprint: { w: 1, h: 1 },
    placement: "floor",
    walkable: true,
    minSpaceLevel: 1,
    utility: 0,
    scenery: 6,
    builtin: false,
    removable: true,
    zoneOnly: false,
    limit: { perSpace: 1 },
    priority: "P2",
  },
  {
    itemKey: "recorder",
    kind: "furniture",
    name: "Máy quay",
    function: "recorder",
    price: 600,
    hourlyPrice: 50,
    footprint: { w: 1, h: 1 },
    placement: "floor",
    walkable: false,
    minSpaceLevel: 2,
    utility: 6,
    scenery: 0,
    builtin: false,
    removable: true,
    zoneOnly: true,
    limit: { perSpace: 1 },
    priority: "P2",
  },
  // --- Trang trí (30–80 Xu, P0) ----------------------------------------
  decor("potted_plant", "Chậu cây", 30, 1, 1, "floor", 2),
  decor("wall_clock", "Đồng hồ treo tường", 40, 1, 1, "wall", 2),
  decor("rug", "Thảm", 40, 2, 2, "floor", 2, true),
  decor("painting", "Tranh", 50, 1, 1, "wall", 3),
  decor("bench", "Ghế dài", 50, 2, 1, "floor", 2),
  decor("floor_lamp", "Đèn cây", 60, 1, 1, "floor", 3),
  decor("big_plant", "Cây lớn", 70, 1, 1, "floor", 4),
  decor("sofa", "Sofa", 80, 2, 1, "floor", 4),
];

function decor(
  itemKey: string,
  name: string,
  price: number,
  w: number,
  h: number,
  placement: ItemPlacement,
  scenery: number,
  walkable = false,
): FurnitureItem {
  return {
    itemKey,
    kind: "furniture",
    name,
    function: null,
    price,
    footprint: { w, h },
    placement,
    walkable,
    minSpaceLevel: 1,
    utility: 0,
    scenery,
    builtin: false,
    removable: true,
    zoneOnly: false,
    limit: {},
    priority: "P0",
  };
}

export const ITEMS_BY_KEY: ReadonlyMap<string, FurnitureItem> = new Map(
  FURNITURE_ITEMS.map((i) => [i.itemKey, i]),
);

export function getFurniture(itemKey: string): FurnitureItem | undefined {
  return ITEMS_BY_KEY.get(itemKey);
}

/** Món bán được trong cửa hàng ở cấp xóm `level`. */
export function shopItems(level: number): FurnitureItem[] {
  return FURNITURE_ITEMS.filter((i) => i.price !== null && !i.retired && i.minSpaceLevel <= level);
}
