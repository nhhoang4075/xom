/**
 * Catalog đồ mặc `wearable` (các lựa chọn diện mạo của avatar). Nguồn sự thật để seed bảng `items`.
 * Spec: spec/13-avatar.md. `itemKey` ổn định mãi mãi; bỏ món thì đặt `retired: true`.
 * Giá (Xu, ví cá nhân) là đề xuất, cân bằng lại sau beta. `price: 0` = miễn phí, ai cũng có.
 *
 * Màu không nằm trong file ảnh: mỗi món có một kênh đổi màu (`palette`) và danh sách biến thể.
 * Ảnh: `avatars/<layer>/<item-key-kebab>.png` (+ `-back.png` nếu `hasBack`).
 */
import type { LOOK_LAYERS } from "@xom/protocol/enums";
import type { CatalogItemBase } from "./items.ts";

/** Một lớp của diện mạo (Look): `body`, `skin`, `eyes`, `hair`, `top`, `bottom`, `shoes`, `accessory`. Lấy từ `LOOK_LAYERS` của protocol. */
export type LookLayer = (typeof LOOK_LAYERS)[number];

/** Dải 4 sắc (mã màu hex) từ sáng đến đậm. Thay đúng từng màu khoá khi ghép lớp. */
export type Ramp = readonly [string, string, string, string];

/**
 * Kênh đổi màu của một món:
 * - `skin`: màu da
 * - `hair`: màu tóc
 * - `iris`: màu mắt
 * - `primary`: màu vải chính (áo, quần, giày, phụ kiện)
 */
export type PaletteChannel = "skin" | "hair" | "iris" | "primary";

/** Một biến thể màu của món wearable. */
export interface WearableVariant {
  /** Khoá màu, ổn định (lưu trong `users.look`). */
  key: string;
  /** Tên màu hiện trên giao diện. */
  name: string;
}

/** Một món đồ mặc (wearable) trong catalog; giá trong ví cá nhân (Xu). Spec 13. */
export interface WearableItem extends CatalogItemBase {
  kind: "wearable";
  /** Lớp diện mạo mà món này thuộc về. */
  layer: LookLayer;
  /** Kênh đổi màu; `null` = màu cố định trong ảnh. */
  palette: PaletteChannel | null;
  /** Khoá biến thể dùng được. Rỗng khi `palette: null`. */
  variants: readonly string[];
  /** Biến thể mặc định; `null` khi `palette: null`. */
  defaultVariant: string | null;
  /** `false` = có ảnh riêng cho hàng `right` (món không đối xứng). */
  mirrorRight: boolean;
  /** Có `-back.png` vẽ sau thân (tóc dài, ba lô). */
  hasBack: boolean;
  /** Chỉ `top`: che cả phần dưới, `bottom` được để trống. */
  fullBody?: boolean;
  /** Lớp này không có ảnh (chỉ là bảng màu áp lên lớp khác): `skin`. */
  noSheet?: boolean;
  /** Nguồn asset, để lập trang Ghi công. */
  source: "limezu" | "xom";
}

// --- Bảng màu --------------------------------------------------------------

/** Màu khoá trong ảnh nguồn của từng kênh, cũng là biến thể mặc định; khi ghép lớp thay từng màu khoá bằng màu của biến thể. */
export const KEY_RAMPS: Readonly<Record<PaletteChannel, Ramp>> = {
  skin: ["#ffe0c7", "#f2c09b", "#d99a74", "#b0714f"],
  hair: ["#7a5a48", "#5c4033", "#43302a", "#2e211d"],
  iris: ["#5c4033", "#5c4033", "#5c4033", "#5c4033"],
  primary: ["#8fb3e0", "#6b93c9", "#4f76ad", "#3a5785"],
};

/** Bảng màu da: khoá `tone_1` đến `tone_8`, kèm tên hiện và {@link Ramp}. */
export const SKIN_TONES: Readonly<Record<string, { name: string; ramp: Ramp }>> = {
  tone_1: { name: "Rất sáng", ramp: ["#fff0e4", "#fbd9c2", "#e9b89a", "#c99178"] },
  tone_2: { name: "Sáng", ramp: ["#ffe6d0", "#f6cba8", "#e0a882", "#bd8160"] },
  tone_3: { name: "Sáng ấm", ramp: ["#ffe0c7", "#f2c09b", "#d99a74", "#b0714f"] },
  tone_4: { name: "Trung bình", ramp: ["#f4cfa6", "#e0ae80", "#c48d5f", "#9c6a43"] },
  tone_5: { name: "Ngăm", ramp: ["#e2b48a", "#c99466", "#a8754a", "#835634"] },
  tone_6: { name: "Nâu", ramp: ["#c99268", "#a8744c", "#875837", "#663f26"] },
  tone_7: { name: "Nâu đậm", ramp: ["#a5704b", "#855536", "#663f27", "#4a2c1b"] },
  tone_8: { name: "Rất đậm", ramp: ["#7f5238", "#643f2a", "#4b2e1f", "#331f15"] },
};

/** Bảng màu tóc: khoá màu, tên hiện và {@link Ramp}. */
export const HAIR_COLORS: Readonly<Record<string, { name: string; ramp: Ramp }>> = {
  black: { name: "Đen", ramp: ["#4a4250", "#2f2a35", "#211d26", "#16131a"] },
  dark_brown: { name: "Nâu đen", ramp: ["#7a5a48", "#5c4033", "#43302a", "#2e211d"] },
  brown: { name: "Nâu", ramp: ["#a77a52", "#86603f", "#674830", "#4a3222"] },
  chestnut: { name: "Hạt dẻ", ramp: ["#b86b45", "#954f30", "#733a23", "#522718"] },
  blonde: { name: "Vàng", ramp: ["#f1d68c", "#d9b866", "#b8944a", "#8f6f34"] },
  ash: { name: "Khói", ramp: ["#b9b3b8", "#959097", "#736f77", "#535058"] },
  white: { name: "Bạc", ramp: ["#f4f2f5", "#d9d5dc", "#b7b2bc", "#908a96"] },
  pink: { name: "Hồng", ramp: ["#f3b2c4", "#de8ba3", "#bd6683", "#924763"] },
  blue: { name: "Xanh dương", ramp: ["#8fb1e8", "#6a8fd0", "#4c6fb0", "#364f85"] },
  green: { name: "Xanh lá", ramp: ["#9fcf98", "#78ae72", "#578c54", "#3c663b"] },
};

/** Bảng màu mắt (mống mắt): khoá màu, tên hiện và {@link Ramp} (4 sắc giống nhau). */
export const IRIS_COLORS: Readonly<Record<string, { name: string; ramp: Ramp }>> = {
  brown: { name: "Nâu", ramp: ["#5c4033", "#5c4033", "#5c4033", "#5c4033"] },
  black: { name: "Đen", ramp: ["#2a2433", "#2a2433", "#2a2433", "#2a2433"] },
  blue: { name: "Xanh dương", ramp: ["#3f6fb5", "#3f6fb5", "#3f6fb5", "#3f6fb5"] },
  green: { name: "Xanh lá", ramp: ["#4c8a55", "#4c8a55", "#4c8a55", "#4c8a55"] },
  gray: { name: "Xám", ramp: ["#7b8190", "#7b8190", "#7b8190", "#7b8190"] },
};

/** Bảng màu vải (kênh `primary`): khoá màu, tên hiện và {@link Ramp}. */
export const CLOTH_COLORS: Readonly<Record<string, { name: string; ramp: Ramp }>> = {
  white: { name: "Trắng", ramp: ["#ffffff", "#ecebef", "#cfcdd6", "#a8a5b3"] },
  black: { name: "Đen", ramp: ["#55505e", "#3b3743", "#2a2731", "#1c1a21"] },
  gray: { name: "Xám", ramp: ["#c3c5cc", "#a0a3ad", "#7e818c", "#5e616b"] },
  navy: { name: "Xanh than", ramp: ["#5d6f9e", "#45567f", "#334163", "#232d47"] },
  blue: { name: "Xanh dương", ramp: ["#8fb3e0", "#6b93c9", "#4f76ad", "#3a5785"] },
  green: { name: "Xanh lá", ramp: ["#a3cf9c", "#7fb07a", "#5f8f5d", "#456b45"] },
  yellow: { name: "Vàng", ramp: ["#f7e19a", "#ecc96a", "#d1a845", "#a8812f"] },
  red: { name: "Đỏ", ramp: ["#f19a92", "#dc6f68", "#b8504d", "#8c3838"] },
  pink: { name: "Hồng", ramp: ["#f7c1d2", "#e99ab3", "#cc7393", "#a05373"] },
  beige: { name: "Be", ramp: ["#efe2c9", "#dbc8a6", "#bfa983", "#978262"] },
};

const SKIN_KEYS = Object.keys(SKIN_TONES);
const HAIR_KEYS = Object.keys(HAIR_COLORS);
const IRIS_KEYS = Object.keys(IRIS_COLORS);
const CLOTH_KEYS = Object.keys(CLOTH_COLORS);

/** Bảng màu theo kênh, để client tra ramp từ `variant`. */
export const PALETTES: Readonly<
  Record<PaletteChannel, Readonly<Record<string, { name: string; ramp: Ramp }>>>
> = {
  skin: SKIN_TONES,
  hair: HAIR_COLORS,
  iris: IRIS_COLORS,
  primary: CLOTH_COLORS,
};

// --- Catalog ---------------------------------------------------------------

type Opts = Partial<Pick<WearableItem, "mirrorRight" | "hasBack" | "fullBody" | "priority" | "source">> & {
  variants?: readonly string[];
  defaultVariant?: string | null;
};

function w(
  itemKey: string,
  layer: LookLayer,
  name: string,
  price: number,
  palette: PaletteChannel | null,
  defaultVariant: string | null,
  opts: Opts = {},
): WearableItem {
  const all =
    palette === "skin"
      ? SKIN_KEYS
      : palette === "hair"
        ? HAIR_KEYS
        : palette === "iris"
          ? IRIS_KEYS
          : palette === "primary"
            ? CLOTH_KEYS
            : [];
  return {
    itemKey,
    kind: "wearable",
    name,
    price,
    priority: opts.priority ?? "P0",
    layer,
    palette,
    variants: opts.variants ?? all,
    defaultVariant: opts.defaultVariant ?? defaultVariant,
    mirrorRight: opts.mirrorRight ?? true,
    hasBack: opts.hasBack ?? false,
    ...(opts.fullBody ? { fullBody: true } : {}),
    ...(layer === "skin" ? { noSheet: true } : {}),
    source: opts.source ?? "xom",
  };
}

/** Toàn bộ catalog đồ mặc wearable; nguồn sự thật để seed bảng `items`. `price: 0` = miễn phí, ai cũng có. */
export const WEARABLE_ITEMS: readonly WearableItem[] = [
  // body: dáng người, tô bằng màu khoá da (kênh skin lấy từ lớp `skin`)
  w("body_basic", "body", "Dáng chuẩn", 0, null, null),
  w("body_round", "body", "Dáng tròn", 0, null, null),

  // skin: không có ảnh, chỉ là bảng màu áp lên body
  w("skin_basic", "skin", "Tông da", 0, "skin", "tone_3"),

  // eyes
  w("eyes_round", "eyes", "Mắt tròn", 0, "iris", "brown"),
  w("eyes_smile", "eyes", "Mắt cười", 0, "iris", "brown"),
  w("eyes_calm", "eyes", "Mắt hiền", 0, "iris", "black"),
  w("eyes_sparkle", "eyes", "Mắt long lanh", 40, "iris", "brown"),

  // hair: miễn phí
  w("hair_short", "hair", "Tóc ngắn", 0, "hair", "black"),
  w("hair_side_part", "hair", "Tóc rẽ ngôi", 0, "hair", "black", { mirrorRight: false }),
  w("hair_bob", "hair", "Tóc bob", 0, "hair", "dark_brown"),
  w("hair_long", "hair", "Tóc dài", 0, "hair", "black", { hasBack: true }),
  w("hair_ponytail", "hair", "Tóc đuôi ngựa", 0, "hair", "dark_brown", { hasBack: true }),
  w("hair_buzz", "hair", "Tóc húi cua", 0, "hair", "black"),
  // hair: mua bằng Xu
  w("hair_curly", "hair", "Tóc xoăn", 60, "hair", "brown"),
  w("hair_bun", "hair", "Tóc búi", 60, "hair", "black"),
  w("hair_twin_tails", "hair", "Tóc hai bím", 80, "hair", "chestnut", { hasBack: true }),
  w("hair_messy", "hair", "Tóc bù xù", 80, "hair", "dark_brown"),
  w("hair_wavy_long", "hair", "Tóc dài gợn sóng", 100, "hair", "brown", { hasBack: true }),
  w("hair_undercut", "hair", "Tóc undercut", 120, "hair", "ash", { mirrorRight: false }),

  // top: miễn phí
  w("top_tee", "top", "Áo thun", 0, "primary", "blue"),
  w("top_shirt", "top", "Sơ mi", 0, "primary", "white"),
  w("top_hoodie", "top", "Áo hoodie", 0, "primary", "gray"),
  w("top_polo", "top", "Áo polo", 0, "primary", "navy"),
  // top: mua bằng Xu
  w("top_sweater", "top", "Áo len", 50, "primary", "beige"),
  w("top_striped_tee", "top", "Áo thun kẻ", 50, "primary", "red"),
  w("top_cardigan", "top", "Áo cardigan", 70, "primary", "green"),
  w("top_blazer", "top", "Áo vest", 120, "primary", "black"),
  w("top_jacket", "top", "Áo khoác gió", 90, "primary", "yellow"),
  w("top_dress", "top", "Váy liền", 120, "primary", "pink", { fullBody: true }),
  w("top_ao_dai", "top", "Áo dài", 180, "primary", "white", { fullBody: true, priority: "P1" }),

  // bottom
  w("bottom_jeans", "bottom", "Quần jean", 0, "primary", "navy"),
  w("bottom_trousers", "bottom", "Quần âu", 0, "primary", "black"),
  w("bottom_shorts", "bottom", "Quần short", 0, "primary", "beige"),
  w("bottom_skirt", "bottom", "Chân váy", 50, "primary", "navy"),
  w("bottom_joggers", "bottom", "Quần jogger", 60, "primary", "gray"),
  w("bottom_overalls", "bottom", "Quần yếm", 90, "primary", "blue"),

  // shoes
  w("shoes_sneakers", "shoes", "Giày thể thao", 0, "primary", "white"),
  w("shoes_sandals", "shoes", "Dép quai hậu", 0, "primary", "black"),
  w("shoes_boots", "shoes", "Giày bốt", 60, "primary", "beige"),
  w("shoes_loafers", "shoes", "Giày lười", 40, "primary", "black"),
  w("shoes_high_tops", "shoes", "Giày cổ cao", 80, "primary", "red"),

  // accessory: chỉ mua
  w("acc_glasses", "accessory", "Kính tròn", 40, null, null),
  w("acc_sunglasses", "accessory", "Kính râm", 60, null, null),
  w("acc_headphones", "accessory", "Tai nghe", 80, "primary", "black"),
  w("acc_beanie", "accessory", "Mũ len", 60, "primary", "red"),
  w("acc_cap", "accessory", "Mũ lưỡi trai", 60, "primary", "navy", { mirrorRight: false }),
  w("acc_scarf", "accessory", "Khăn quàng", 70, "primary", "red"),
  w("acc_backpack", "accessory", "Ba lô", 120, "primary", "green", { hasBack: true }),
  w("acc_flower_pin", "accessory", "Kẹp hoa", 200, null, null, { mirrorRight: false, priority: "P1" }),
];

/** Tra nhanh món wearable theo `itemKey`. */
export const WEARABLES_BY_KEY: ReadonlyMap<string, WearableItem> = new Map(
  WEARABLE_ITEMS.map((i) => [i.itemKey, i]),
);

/** Món wearable theo `itemKey`; `undefined` nếu không có. */
export function getWearable(itemKey: string): WearableItem | undefined {
  return WEARABLES_BY_KEY.get(itemKey);
}

/** Các lớp có thể để trống trong `Look`. `bottom` chỉ được trống khi `top` là `fullBody`. */
export const OPTIONAL_LAYERS: readonly LookLayer[] = ["hair", "bottom", "shoes", "accessory"];

/** Diện mạo mặc định của avatar mới (spec 13 §6). Hình dạng chính thức do packages/protocol chốt. */
export const DEFAULT_LOOK = {
  v: 1,
  body: { itemKey: "body_basic" },
  skin: { itemKey: "skin_basic", variant: "tone_3" },
  eyes: { itemKey: "eyes_round", variant: "brown" },
  hair: { itemKey: "hair_short", variant: "black" },
  top: { itemKey: "top_tee", variant: "blue" },
  bottom: { itemKey: "bottom_jeans", variant: "navy" },
  shoes: { itemKey: "shoes_sneakers", variant: "white" },
  accessory: null,
} as const;
