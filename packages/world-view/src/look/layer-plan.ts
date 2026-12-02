import { getWearable, type LookLayer } from "@xom/core/catalog/wearables";
import type { ChannelChoice } from "#src/look/palette-swap.ts";
import type { LookPart, ResolvedLook } from "#src/look/resolve-look.ts";
import { sheetFile } from "#src/look/sheet-files.ts";

export interface DrawStep {
  layer: LookLayer;
  back: boolean;
}

export const DRAW_STEPS: readonly DrawStep[] = [
  { layer: "hair", back: true },
  { layer: "accessory", back: true },
  { layer: "body", back: false },
  { layer: "eyes", back: false },
  { layer: "shoes", back: false },
  { layer: "bottom", back: false },
  { layer: "top", back: false },
  { layer: "hair", back: false },
  { layer: "accessory", back: false },
];

export interface LayerDraw {
  step: number;
  layer: LookLayer;
  back: boolean;
  itemKey: string;
  file: string;
  mirrorRight: boolean;
  channels: ChannelChoice[];
}

function choice(channel: ChannelChoice["channel"], variant: string | undefined): ChannelChoice[] {
  return variant === undefined ? [] : [{ channel, variant }];
}

function channelsOf(layer: LookLayer, part: LookPart, look: ResolvedLook): ChannelChoice[] {
  if (layer === "body") return choice("skin", look.skin.variant);
  const palette = getWearable(part.itemKey)?.palette;
  const own = palette ? choice(palette, part.variant) : [];
  return layer === "eyes" ? [...own, ...choice("hair", look.hair?.variant)] : own;
}

function partOf(look: ResolvedLook, layer: LookLayer): LookPart | null {
  return layer === "skin" ? null : look[layer];
}

export function layerPlan(look: ResolvedLook): LayerDraw[] {
  const hidesBottom = getWearable(look.top.itemKey)?.fullBody === true;
  const draws: LayerDraw[] = [];
  DRAW_STEPS.forEach(({ layer, back }, index) => {
    const part = partOf(look, layer);
    if (part === null || (layer === "bottom" && hidesBottom)) return;
    const wearable = getWearable(part.itemKey);
    if (back && wearable?.hasBack !== true) return;
    draws.push({
      step: index + 1,
      layer,
      back,
      itemKey: part.itemKey,
      file: sheetFile(layer, part.itemKey, back),
      mirrorRight: wearable?.mirrorRight ?? true,
      channels: channelsOf(layer, part, look),
    });
  });
  return draws;
}
