/**
 * Catalog đồ mặc `wearable` (các lựa chọn diện mạo của avatar). Nguồn sự thật để seed bảng `items`.
 * Spec: spec/13-avatar.md. `itemKey` ổn định mãi mãi; bỏ món thì đặt `retired: true`.
 *
 * Mỗi món là một kiểu; màu là `variant` (số thứ tự hai chữ số), mỗi biến thể là một file PNG dựng sẵn:
 * `avatars/<layer>/<item-key-kebab>[-<variant>].png` (spec/13 mục 5 và 9). Thêm kiểu hoặc màu mới là thêm một dòng ở các bảng bên dưới.
 * Kinh tế dời sang bản sau nên v1 mọi món `price: 0`.
 */
import type { LOOK_LAYERS } from "@xom/protocol/enums";
import type { CatalogItemBase } from "./items.ts";

/** Một lớp của diện mạo (Look): `body`, `hair`, `outfit`, `accessory`. Lấy từ `LOOK_LAYERS` của protocol. */
export type LookLayer = (typeof LOOK_LAYERS)[number];

/** Một món đồ mặc (wearable) trong catalog; giá trong ví cá nhân (Xu). Spec 13. */
export interface WearableItem extends CatalogItemBase {
  kind: "wearable";
  /** Lớp diện mạo mà món này thuộc về. */
  layer: LookLayer;
  /** Khoá biến thể màu dùng được (lưu trong `users.look`). Rỗng khi món chỉ có một màu (thân). */
  variants: readonly string[];
  /** Biến thể mặc định; `null` khi `variants` rỗng. */
  defaultVariant: string | null;
  /** `false` = có ảnh riêng cho hàng `right` (món không đối xứng). v1: mọi món lật từ hàng `left`. */
  mirrorRight: boolean;
  /** Nguồn asset, để lập trang Ghi công. */
  source: "limezu" | "xom";
}

// --- Bảng kiểu và màu ------------------------------------------------------

/** Số thứ tự `1..count` thành khoá biến thể hai chữ số: `variantKeys(3)` → `["01", "02", "03"]`. */
export function variantKeys(count: number): readonly string[] {
  return Array.from({ length: count }, (_, i) => String(i + 1).padStart(2, "0"));
}

/** Thân: mỗi file là một tông da, đã gồm mắt (spec/13 mục 4). */
const BODY_STYLES: readonly string[] = ["01", "02", "03"];

/** Số màu của mỗi kiểu tóc; mọi kiểu LimeZu đang bật có 7 màu. Kiểu `05`, `22` chưa dựng cho dáng mới. */
const HAIR_VARIANT_COUNT = 7;
const HAIR_STYLES: readonly string[] = [
  "01",
  "02",
  "03",
  "04",
  "06",
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
  "13",
  "14",
  "15",
  "16",
  "17",
  "18",
  "19",
  "20",
  "21",
  "23",
  "24",
  "25",
  "26",
];

/** Số màu của từng kiểu trang phục đang bật (`design/outfits.json`). */
const OUTFIT_VARIANT_COUNTS: Readonly<Record<string, number>> = {
  "01": 10,
  "02": 4,
  "03": 4,
  "04": 3,
  "05": 5,
  "07": 4,
  "11": 4,
  "14": 5,
  "16": 3,
  "19": 4,
  "20": 3,
  "21": 4,
};

// --- Catalog ---------------------------------------------------------------

/** Khoá món từ tên lớp và mã kiểu: `itemKeyOf("hair", "01")` → `hair_01`. */
function itemKeyOf(prefix: string, style: string): string {
  return `${prefix}_${style}`;
}

function wearable(
  prefix: string,
  style: string,
  layer: LookLayer,
  name: string,
  variantCount: number,
): WearableItem {
  const variants = variantKeys(variantCount);
  return {
    itemKey: itemKeyOf(prefix, style),
    kind: "wearable",
    name,
    price: 0,
    priority: "P0",
    layer,
    variants,
    defaultVariant: variants[0] ?? null,
    mirrorRight: true,
    source: "limezu",
  };
}

/** Toàn bộ catalog đồ mặc wearable; nguồn sự thật để seed bảng `items`. `price: 0` = miễn phí, ai cũng có. */
export const WEARABLE_ITEMS: readonly WearableItem[] = [
  ...BODY_STYLES.map((s) => wearable("body", s, "body", `Thân ${s}`, 0)),
  ...HAIR_STYLES.map((s) => wearable("hair", s, "hair", `Tóc ${s}`, HAIR_VARIANT_COUNT)),
  ...Object.entries(OUTFIT_VARIANT_COUNTS).map(([s, n]) =>
    wearable("outfit", s, "outfit", `Trang phục ${s}`, n),
  ),
];

/** Tra nhanh món wearable theo `itemKey`. */
export const WEARABLES_BY_KEY: ReadonlyMap<string, WearableItem> = new Map(
  WEARABLE_ITEMS.map((i) => [i.itemKey, i]),
);

/** Món wearable theo `itemKey`; `undefined` nếu không có. */
export function getWearable(itemKey: string): WearableItem | undefined {
  return WEARABLES_BY_KEY.get(itemKey);
}

/** Các lớp có thể để trống (`null`) trong `Look`; `body` và `outfit` luôn có. */
export const OPTIONAL_LAYERS: readonly LookLayer[] = ["hair", "accessory"];

/** Diện mạo mặc định của avatar mới (spec 13 mục 6). Hình dạng chính thức (`Look`) do packages/protocol chốt; core chỉ giữ giá trị. */
export const DEFAULT_LOOK = {
  v: 1,
  body: { itemKey: "body_01" },
  hair: { itemKey: "hair_01", variant: "01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  accessory: null,
} as const;
