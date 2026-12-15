import type { LOOK_LAYERS } from "@xom/protocol/enums";
import type { CatalogItemBase } from "./items.ts";

export type LookLayer = (typeof LOOK_LAYERS)[number];

export interface WearableItem extends CatalogItemBase {
  kind: "wearable";
  layer: LookLayer;
  variants: readonly string[];
  source: "limezu" | "xom";
}

const BODY_STYLES: readonly string[] = ["01", "02", "03"];

const OUTFIT_STYLES: readonly (readonly [style: string, variants: number])[] = [
  ["01", 10],
  ["02", 4],
  ["03", 4],
  ["04", 3],
  ["05", 5],
  ["07", 4],
  ["11", 4],
  ["14", 5],
  ["16", 3],
  ["19", 4],
  ["20", 3],
  ["21", 4],
];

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
const HAIR_VARIANTS = 7;

function variantsUpTo(count: number): readonly string[] {
  return Array.from({ length: count }, (_, index) => String(index + 1).padStart(2, "0"));
}

export const WEARABLE_PRICES: Readonly<Record<string, number>> = {
  hair_10: 30,
  hair_11: 30,
  hair_12: 30,
  hair_13: 30,
  hair_14: 50,
  hair_15: 50,
  hair_16: 50,
  hair_17: 50,
  outfit_05: 60,
  outfit_07: 60,
  hair_18: 70,
  hair_19: 70,
  hair_20: 70,
  hair_21: 70,
  outfit_11: 80,
  outfit_14: 80,
  outfit_16: 100,
  outfit_19: 100,
  hair_23: 100,
  hair_24: 100,
  hair_25: 100,
  hair_26: 100,
  outfit_20: 120,
  outfit_21: 150,
};

function wearable(layer: LookLayer, style: string, name: string, variants: readonly string[]): WearableItem {
  const itemKey = `${layer}_${style}`;
  return {
    itemKey,
    kind: "wearable",
    name,
    price: WEARABLE_PRICES[itemKey] ?? 0,
    priority: "P0",
    layer,
    variants,
    source: "limezu",
  };
}

export const WEARABLE_ITEMS: readonly WearableItem[] = [
  ...BODY_STYLES.map((style) => wearable("body", style, `Tông da ${style}`, [])),
  ...OUTFIT_STYLES.map(([style, count]) =>
    wearable("outfit", style, `Trang phục ${style}`, variantsUpTo(count)),
  ),
  ...HAIR_STYLES.map((style) => wearable("hair", style, `Kiểu tóc ${style}`, variantsUpTo(HAIR_VARIANTS))),
];

export const WEARABLES_BY_KEY: ReadonlyMap<string, WearableItem> = new Map(
  WEARABLE_ITEMS.map((item) => [item.itemKey, item]),
);

export function getWearable(itemKey: string): WearableItem | undefined {
  return WEARABLES_BY_KEY.get(itemKey);
}

export const OPTIONAL_LAYERS: readonly LookLayer[] = ["hair"];
