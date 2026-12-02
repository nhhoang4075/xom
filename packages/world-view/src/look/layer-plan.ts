import type { LookLayer } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { sheetFile } from "#src/look/sheet-files.ts";

export interface LayerDraw {
  step: number;
  layer: LookLayer;
  itemKey: string;
  file: string;
}

export function layerPlan(look: Look): LayerDraw[] {
  const parts: readonly [LookLayer, { itemKey: string; variant?: string } | null][] = [
    ["body", look.body],
    ["outfit", look.outfit],
    ["hair", look.hair],
  ];
  const draws: LayerDraw[] = [];
  parts.forEach(([layer, part], index) => {
    if (part === null) return;
    draws.push({
      step: index + 1,
      layer,
      itemKey: part.itemKey,
      file: sheetFile(layer, part.itemKey, part.variant),
    });
  });
  return draws;
}
