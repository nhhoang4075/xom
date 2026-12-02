import { type LookLayer, WEARABLE_ITEMS } from "@xom/core/catalog/wearables";

export function sheetFile(layer: LookLayer, itemKey: string, variant: string | undefined): string {
  return `${layer}/${itemKey.replaceAll("_", "-")}${variant === undefined ? "" : `-${variant}`}.png`;
}

export function catalogSheetFiles(): string[] {
  return WEARABLE_ITEMS.flatMap((item) =>
    item.variants.length === 0
      ? [sheetFile(item.layer, item.itemKey, undefined)]
      : item.variants.map((variant) => sheetFile(item.layer, item.itemKey, variant)),
  );
}
