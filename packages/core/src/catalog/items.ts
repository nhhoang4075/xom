import type { ITEM_FUNCTIONS, ITEM_KINDS } from "@xom/protocol/enums";
import type { ZoneKind } from "#src/sim/map.ts";

export type ItemKind = (typeof ITEM_KINDS)[number];
export type ItemFunction = (typeof ITEM_FUNCTIONS)[number];
export type Priority = "P0" | "P1" | "P2";
export type ItemPlacement = "floor" | "wall";

export interface CatalogItemBase {
  itemKey: string;
  kind: ItemKind;
  name: string;
  price: number | null;
  priority: Priority;
  retired?: boolean;
}

export interface FurnitureItem extends CatalogItemBase {
  kind: "furniture";
  function: ItemFunction | null;
  footprint: { w: number; h: number };
  placement: ItemPlacement;
  walkable: boolean;
  minSpaceLevel: 1 | 2 | 3 | 4;
  utility: number;
  scenery: number;
  builtin: boolean;
  removable: boolean;
  zoneOnly: boolean;
  rooms?: readonly ZoneKind[];
  limit: { perSpace?: number; perZone?: number };
  upgradePrices?: number[];
  hourlyPrice?: number;
}

export const FURNITURE_ITEMS: readonly FurnitureItem[] = [
  {
    itemKey: "whiteboard",
    retired: true,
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
    retired: true,
    kind: "furniture",
    name: "Bảng ghi chú",
    function: "note_board",
    price: 60,
    footprint: { w: 2, h: 1 },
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
    price: null,
    footprint: { w: 1, h: 1 },
    placement: "floor",
    walkable: false,
    minSpaceLevel: 1,
    utility: 4,
    scenery: 1,
    builtin: true,
    removable: true,
    zoneOnly: false,
    limit: { perZone: 1 },
    priority: "P1",
  },
  {
    itemKey: "fame_board",
    retired: true,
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
    retired: true,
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
    name: "Mèo",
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
    price: 750,
    hourlyPrice: 50,
    footprint: { w: 1, h: 1 },
    placement: "floor",
    walkable: false,
    minSpaceLevel: 1,
    utility: 6,
    scenery: 0,
    builtin: true,
    removable: false,
    zoneOnly: true,
    rooms: ["meeting"],
    limit: { perZone: 1 },
    priority: "P2",
  },
  decor("potted_plant", "Cây nhỏ", 30, 1, 1, "floor", 2),
  decor("wall_clock", "Đồng hồ treo tường", 50, 1, 1, "wall", 2),
  { ...decor("rug", "Thảm", 40, 2, 2, "floor", 2, true), retired: true },
  decor("painting", "Tranh", 50, 1, 1, "wall", 3),
  { ...decor("bench", "Ghế dài", 50, 2, 1, "floor", 2), retired: true },
  decor("floor_lamp", "Đèn cây", 60, 1, 1, "floor", 3),
  decor("big_plant", "Cây lớn", 60, 2, 1, "floor", 4),
  { ...decor("sofa", "Sofa", 80, 2, 1, "floor", 4), retired: true },
  decor("balloon_yellow", "Bóng bay vàng", 20, 1, 1, "floor", 1, true),
  decor("balloon_blue", "Bóng bay lam", 20, 1, 1, "floor", 1, true),
  decor("balloon_red", "Bóng bay đỏ", 20, 1, 1, "floor", 1, true),
  decor("balloon_green", "Bóng bay lục", 20, 1, 1, "floor", 1, true),
  decor("easel", "Giá tranh", 100, 1, 1, "floor", 3),
  decor("christmas_tree", "Thông Giáng sinh", 150, 2, 1, "floor", 5),
  decor("snack_fridge", "Đồ ăn vặt", 200, 2, 1, "floor", 3),
  decor("piano", "Piano", 400, 2, 1, "floor", 6),
  decor("gold_statue", "Tượng vàng", 500, 1, 1, "floor", 8),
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

export function shopItems(level: number): FurnitureItem[] {
  return FURNITURE_ITEMS.filter((i) => i.price !== null && !i.retired && i.minSpaceLevel <= level);
}
