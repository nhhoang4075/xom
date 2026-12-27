import { ITEMS_BY_KEY } from "#src/catalog/items.ts";

export const USER_LEVEL_MAX = 99;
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

export interface UserXpProgress {
  userLevel: number;
  xpInLevel: number;
  xpToNextLevel: number | null;
}

export function userXpProgress(xp: number): UserXpProgress {
  const level = userLevel(xp);
  const levelStartXp = xpForLevel(level);
  return {
    userLevel: level,
    xpInLevel: Math.max(0, xp - levelStartXp),
    xpToNextLevel: level >= USER_LEVEL_MAX ? null : xpForLevel(level + 1) - levelStartXp,
  };
}

export type SpacePerk = "wall_floor_colors" | "space_emotes" | "vanity_link" | "featured";

export interface SpaceLevelDef {
  level: 1 | 2 | 3 | 4;
  minContributed: number;
  itemSlots: number;
  whiteboards: number;
  extraAreas: number;
  storageBytes: number;
  stageCapacity: number;
  perks: SpacePerk[];
}

const GB = 1024 ** 3;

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

export function contributedToNextLevel(totalContributed: number): number | null {
  const next = SPACE_LEVELS.find((d) => d.minContributed > totalContributed);
  return next ? next.minContributed - totalContributed : null;
}

export interface PlacedItem {
  itemKey: string;
  level?: number;
}

export const SCENERY_COPIES_COUNTED = 3;
export const SHELF_UTILITY_PER_UPGRADE = 2;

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
