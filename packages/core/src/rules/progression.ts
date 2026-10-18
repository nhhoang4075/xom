/**
 * Cấp user (từ XP), cấp xóm (từ tổng Xu từng góp vào quỹ), sao xóm (tiện ích + cảnh quan).
 * Nguồn: spec/02-domain.md §3.5–3.7.
 */
import { ITEMS_BY_KEY } from "#src/catalog/items.ts";

// ---------------------------------------------------------------- cấp user

export const USER_LEVEL_MAX = 99;
/** XP luỹ kế cần để đạt cấp n: 50·n·(n−1). Cấp 2 = 100, cấp 5 = 1.000, cấp 10 = 4.500 (đề xuất). */
export const USER_LEVEL_XP_FACTOR = 50;

export function xpForLevel(level: number): number {
  const n = Math.max(1, Math.min(USER_LEVEL_MAX, Math.floor(level)));
  return USER_LEVEL_XP_FACTOR * n * (n - 1);
}

export function userLevel(xp: number): number {
  if (xp <= 0) return 1;
  let n = Math.floor((1 + Math.sqrt(1 + (8 * xp) / USER_LEVEL_XP_FACTOR)) / 2);
  while (n > 1 && xpForLevel(n) > xp) n--;
  while (n < USER_LEVEL_MAX && xpForLevel(n + 1) <= xp) n++;
  return Math.min(USER_LEVEL_MAX, Math.max(1, n));
}

// ---------------------------------------------------------------- cấp xóm

export type SpacePerk = "wall_floor_colors" | "space_emotes" | "vanity_link" | "featured";

export interface SpaceLevelDef {
  level: 1 | 2 | 3 | 4;
  /** Tổng Xu từng góp vào quỹ (không phải số dư). */
  minContributed: number;
  /** Số đồ mua được đặt cùng lúc (đồ có sẵn từ template không tính). */
  itemSlots: number;
  /** Tổng số bảng trắng (kể cả bảng có sẵn). */
  whiteboards: number;
  /** Số khu mở thêm tối đa (không tính khu gốc). */
  extraAreas: number;
  storageBytes: number;
  stageCapacity: number;
  perks: SpacePerk[];
}

const GB = 1024 ** 3;

/** Ngưỡng và ô đặt đồ cấp 1–3 đã chốt; cấp 4 ô đặt đồ, số bảng trắng, khu, sức chứa sân khấu cấp 1–3 là đề xuất. */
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

export function spaceLevel(totalContributed: number): SpaceLevelDef {
  let found = SPACE_LEVELS[0] as SpaceLevelDef;
  for (const def of SPACE_LEVELS) if (totalContributed >= def.minContributed) found = def;
  return found;
}

/** Xu còn thiếu tới cấp sau; `null` nếu đã cấp cao nhất. */
export function contributedToNextLevel(totalContributed: number): number | null {
  const next = SPACE_LEVELS.find((d) => d.minContributed > totalContributed);
  return next ? next.minContributed - totalContributed : null;
}

// ---------------------------------------------------------------- sao xóm

export interface PlacedItem {
  itemKey: string;
  /** Cấp nâng cấp (kệ tài liệu 1–3). Mặc định 1. */
  level?: number;
}

/** Mỗi itemKey trang trí tính tối đa 3 bản (đề xuất): khuyến khích đa dạng, chống rải một món. */
export const SCENERY_COPIES_COUNTED = 3;
/** Kệ tài liệu: mỗi cấp nâng thêm +2 tiện ích (đề xuất). */
export const SHELF_UTILITY_PER_UPGRADE = 2;

/**
 * Ngưỡng sao (đề xuất): sao = 1 + số ngưỡng đạt. Mỗi ngưỡng cần tổng điểm VÀ điểm trục yếu hơn,
 * để xóm phải cân cả tiện ích lẫn cảnh quan (giống đảo 5 sao của Animal Crossing).
 */
export const STAR_THRESHOLDS: readonly { total: number; minAxis: number }[] = [
  { total: 15, minAxis: 3 },
  { total: 30, minAxis: 8 },
  { total: 50, minAxis: 15 },
  { total: 75, minAxis: 25 },
];

export interface SpaceStars {
  stars: 1 | 2 | 3 | 4 | 5;
  utility: number;
  scenery: number;
}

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
