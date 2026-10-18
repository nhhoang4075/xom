/**
 * Cấp user (từ XP), cấp xóm (từ tổng Xu từng góp vào quỹ), sao xóm (tiện ích + cảnh quan).
 * Nguồn: spec/02-domain.md §3.5–3.7.
 */
import { ITEMS_BY_KEY } from "#src/catalog/items.ts";

// ---------------------------------------------------------------- cấp user

/** Cấp user tối đa: 99. */
export const USER_LEVEL_MAX = 99;
/** Hệ số công thức XP luỹ kế để đạt cấp n: 50·n·(n−1). Cấp 2 = 100 XP, cấp 5 = 1.000, cấp 10 = 4.500 (đề xuất). */
export const USER_LEVEL_XP_FACTOR = 50;

/** XP luỹ kế cần để đạt cấp `level` (kẹp trong 1..{@link USER_LEVEL_MAX}). */
export function xpForLevel(level: number): number {
  const n = Math.max(1, Math.min(USER_LEVEL_MAX, Math.floor(level)));
  return USER_LEVEL_XP_FACTOR * n * (n - 1);
}

/** Cấp user (UserLevel) tính từ tổng XP; tối thiểu 1, tối đa {@link USER_LEVEL_MAX}. */
export function userLevel(xp: number): number {
  if (xp <= 0) return 1;
  let n = Math.floor((1 + Math.sqrt(1 + (8 * xp) / USER_LEVEL_XP_FACTOR)) / 2);
  while (n > 1 && xpForLevel(n) > xp) n--;
  while (n < USER_LEVEL_MAX && xpForLevel(n + 1) <= xp) n++;
  return Math.min(USER_LEVEL_MAX, Math.max(1, n));
}

// ---------------------------------------------------------------- cấp xóm

/**
 * Đặc quyền của cấp xóm:
 * - `wall_floor_colors`: đổi màu tường/sàn (từ cấp 2)
 * - `space_emotes`: emote riêng của xóm (từ cấp 2)
 * - `vanity_link`: link đẹp `xom.app/<slug>` (từ cấp 3)
 * - `featured`: hiện ở "Xóm nổi bật" (cấp 4)
 */
export type SpacePerk = "wall_floor_colors" | "space_emotes" | "vanity_link" | "featured";

/** Định nghĩa một cấp xóm (SpaceLevel 1-4) và giới hạn đi kèm. Bảng ở {@link SPACE_LEVELS}; spec 02 §3.6. */
export interface SpaceLevelDef {
  /** Số cấp xóm, 1 đến 4. */
  level: 1 | 2 | 3 | 4;
  /** Tổng Xu từng góp vào quỹ (không phải số dư). */
  minContributed: number;
  /** Số đồ mua được đặt cùng lúc (đồ có sẵn từ template không tính). */
  itemSlots: number;
  /** Tổng số bảng trắng (kể cả bảng có sẵn). */
  whiteboards: number;
  /** Số khu mở thêm tối đa (không tính khu gốc). */
  extraAreas: number;
  /** Dung lượng tủ tài liệu của xóm (byte). */
  storageBytes: number;
  /** Sức chứa sân khấu (số người). */
  stageCapacity: number;
  /** Các đặc quyền mở ở cấp này (cộng dồn từ cấp thấp). */
  perks: SpacePerk[];
}

const GB = 1024 ** 3;

/** Bảng 4 cấp xóm, sắp theo cấp tăng dần. Ngưỡng `minContributed` và ô đặt đồ cấp 1-3 đã chốt; ô đặt đồ cấp 4, số bảng trắng, số khu, sức chứa sân khấu là đề xuất. */
export const SPACE_LEVELS: readonly SpaceLevelDef[] = [
  {
    level: 1,
    minContributed: 0,
    itemSlots: 12,
    whiteboards: 1,
    extraAreas: 1,
    storageBytes: 1 * GB,
    stageCapacity: 50,
    perks: [],
  },
  {
    level: 2,
    minContributed: 1_500,
    itemSlots: 24,
    whiteboards: 2,
    extraAreas: 1,
    storageBytes: 1 * GB,
    stageCapacity: 50,
    perks: ["wall_floor_colors", "space_emotes"],
  },
  {
    level: 3,
    minContributed: 5_000,
    itemSlots: 40,
    whiteboards: 4,
    extraAreas: 2,
    storageBytes: 3 * GB,
    stageCapacity: 50,
    perks: ["wall_floor_colors", "space_emotes", "vanity_link"],
  },
  {
    level: 4,
    minContributed: 12_000,
    itemSlots: 60,
    whiteboards: 6,
    extraAreas: 99,
    storageBytes: 3 * GB,
    stageCapacity: 100,
    perks: ["wall_floor_colors", "space_emotes", "vanity_link", "featured"],
  },
];

/** Cấp xóm tương ứng tổng Xu từng góp vào quỹ (`totalContributed`, không phải số dư). Cấp không bao giờ giảm. */
export function spaceLevel(totalContributed: number): SpaceLevelDef {
  let found = SPACE_LEVELS[0] as SpaceLevelDef;
  for (const def of SPACE_LEVELS) if (totalContributed >= def.minContributed) found = def;
  return found;
}

/** Số Xu còn thiếu để lên cấp xóm kế tiếp; `null` nếu đã ở cấp cao nhất. */
export function contributedToNextLevel(totalContributed: number): number | null {
  const next = SPACE_LEVELS.find((d) => d.minContributed > totalContributed);
  return next ? next.minContributed - totalContributed : null;
}

// ---------------------------------------------------------------- sao xóm

/** Một món đang đặt, dạng tối thiểu để tính sao xóm. */
export interface PlacedItem {
  /** Khoá món trong catalog. */
  itemKey: string;
  /** Cấp nâng cấp (kệ tài liệu 1-3). Mặc định 1. */
  level?: number;
}

/** Mỗi `itemKey` trang trí chỉ tính tối đa 3 bản vào điểm cảnh quan (đề xuất): khuyến khích đa dạng, chống rải một món. */
export const SCENERY_COPIES_COUNTED = 3;
/** Kệ tài liệu: mỗi cấp nâng thêm +2 điểm tiện ích (đề xuất). */
export const SHELF_UTILITY_PER_UPGRADE = 2;

/** Ngưỡng sao (đề xuất): sao = 1 + số ngưỡng đạt. Mỗi ngưỡng cần tổng điểm (`total`) VÀ điểm trục yếu hơn (`minAxis`), để xóm phải cân cả tiện ích lẫn cảnh quan (giống đảo 5 sao của Animal Crossing). */
export const STAR_THRESHOLDS: readonly { total: number; minAxis: number }[] = [
  { total: 15, minAxis: 3 },
  { total: 30, minAxis: 8 },
  { total: 50, minAxis: 15 },
  { total: 75, minAxis: 25 },
];

/** Sao xóm (Stars) và hai trục điểm tạo nên nó. */
export interface SpaceStars {
  /** Số sao, 1 đến 5. */
  stars: 1 | 2 | 3 | 4 | 5;
  /** Điểm tiện ích: tổng điểm cao nhất của mỗi công dụng (function) đang có. */
  utility: number;
  /** Điểm cảnh quan: tổng điểm trang trí (mỗi món tính tối đa {@link SCENERY_COPIES_COUNTED} bản). */
  scenery: number;
}

/** Tính sao xóm từ các món đang đặt (spec 02 §3.7, đề xuất). */
export function spaceStars(placed: readonly PlacedItem[]): SpaceStars {
  const utilityByFunction = new Map<string, number>();
  const copies = new Map<string, number>();
  let scenery = 0;
  for (const p of placed) {
    const def = ITEMS_BY_KEY.get(p.itemKey);
    if (!def) continue;
    const n = (copies.get(p.itemKey) ?? 0) + 1;
    copies.set(p.itemKey, n);
    if (n <= SCENERY_COPIES_COUNTED) scenery += def.scenery;
    if (def.function && def.utility > 0) {
      const lvl = Math.max(1, p.level ?? 1);
      const u = def.utility + (def.function === "shelf" ? (lvl - 1) * SHELF_UTILITY_PER_UPGRADE : 0);
      utilityByFunction.set(def.function, Math.max(utilityByFunction.get(def.function) ?? 0, u));
    }
  }
  let utility = 0;
  for (const u of utilityByFunction.values()) utility += u;
  const total = utility + scenery;
  const minAxis = Math.min(utility, scenery);
  let stars = 1;
  for (const t of STAR_THRESHOLDS) if (total >= t.total && minAxis >= t.minAxis) stars++;
  return { stars: stars as SpaceStars["stars"], utility, scenery };
}
