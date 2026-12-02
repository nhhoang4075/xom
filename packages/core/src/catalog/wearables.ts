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

function wearable(layer: LookLayer, style: string, name: string, variants: readonly string[]): WearableItem {
  return {
    itemKey: `${layer}_${style}`,
    kind: "wearable",
    name,
    price: 0,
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
