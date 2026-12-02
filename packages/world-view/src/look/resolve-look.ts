import { getWearable } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";

export interface LookPart {
  itemKey: string;
  variant?: string;
}

export interface ResolvedLook {
  v: 1;
  body: LookPart;
  skin: LookPart;
  eyes: LookPart;
  hair: LookPart | null;
  top: LookPart;
  bottom: LookPart | null;
  shoes: LookPart | null;
  accessory: LookPart | null;
}

function partOf(itemKey: string): LookPart {
  const variant = getWearable(itemKey)?.defaultVariant;
  return variant ? { itemKey, variant } : { itemKey };
}

export function resolveLook(look: Look): ResolvedLook {
  return {
    v: 1,
    body: partOf(look.body),
    skin: partOf(look.skin),
    eyes: partOf(look.eyes),
    hair: partOf(look.hair),
    top: partOf(look.top),
    bottom: partOf(look.bottom),
    shoes: partOf(look.shoes),
    accessory: look.accessory === null ? null : partOf(look.accessory),
  };
}
