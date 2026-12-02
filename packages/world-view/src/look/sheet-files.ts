import { type LookLayer, WEARABLE_ITEMS } from "@xom/core/catalog/wearables";

export function sheetFile(layer: LookLayer, itemKey: string, back: boolean): string {
  return `${layer}/${itemKey.replaceAll("_", "-")}${back ? "-back" : ""}.png`;
}

export function catalogSheetFiles(): string[] {
  return WEARABLE_ITEMS.filter((item) => !item.noSheet).flatMap((item) => [
    sheetFile(item.layer, item.itemKey, false),
    ...(item.hasBack ? [sheetFile(item.layer, item.itemKey, true)] : []),
  ]);
}
