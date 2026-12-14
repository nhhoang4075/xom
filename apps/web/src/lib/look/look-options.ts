import {
  type LookLayer,
  OPTIONAL_LAYERS,
  WEARABLE_ITEMS,
  type WearableItem,
} from "@xom/core/catalog/wearables";
import type { Look, LookPart } from "@xom/protocol";

export type Owned = ReadonlySet<string>;

const isPaid = (item: WearableItem) => (item.price ?? 0) > 0;
const isFree = (item: WearableItem) => !isPaid(item) && item.retired !== true;

export function stylesOf(layer: LookLayer): readonly WearableItem[] {
  return WEARABLE_ITEMS.filter((item) => item.layer === layer && isFree(item));
}

export function wearableStyles(
  layer: LookLayer,
  owned: Owned,
  catalog: readonly WearableItem[] = WEARABLE_ITEMS,
): readonly WearableItem[] {
  return catalog.filter(
    (item) => item.layer === layer && (isFree(item) || (isPaid(item) && owned.has(item.itemKey))),
  );
}

export function collectionStyles(
  layer: LookLayer,
  owned: Owned,
  catalog: readonly WearableItem[] = WEARABLE_ITEMS,
): readonly WearableItem[] {
  return catalog.filter((item) => item.layer === layer && isPaid(item) && owned.has(item.itemKey));
}

export function shopStyles(
  layer: LookLayer,
  owned: Owned,
  catalog: readonly WearableItem[] = WEARABLE_ITEMS,
): readonly WearableItem[] {
  return catalog.filter(
    (item) => item.layer === layer && isPaid(item) && item.retired !== true && !owned.has(item.itemKey),
  );
}

export function unownedParts(
  look: Look,
  owned: Owned,
  catalog: readonly WearableItem[] = WEARABLE_ITEMS,
): readonly WearableItem[] {
  const keys = [look.body.itemKey, look.outfit.itemKey, look.hair?.itemKey];
  return keys
    .map((key) => catalog.find((item) => item.itemKey === key))
    .filter((item): item is WearableItem => item !== undefined && isPaid(item) && !owned.has(item.itemKey));
}

export function isOptional(layer: LookLayer): boolean {
  return OPTIONAL_LAYERS.includes(layer);
}

function partOf(item: WearableItem, variant: string | undefined): LookPart {
  const kept = variant && item.variants.includes(variant) ? variant : (item.variants[0] as string);
  return { itemKey: item.itemKey, variant: kept };
}

export function withStyle(
  look: Look,
  layer: LookLayer,
  item: WearableItem | null,
  outfitColour?: string,
): Look {
  if (item === null) return layer === "hair" ? { ...look, hair: null } : look;
  if (layer === "body") return { ...look, body: { itemKey: item.itemKey } };
  if (layer === "hair") return { ...look, hair: partOf(item, look.hair?.variant) };
  const worn = look.outfit.itemKey === item.itemKey ? look.outfit.variant : outfitColour;
  return { ...look, outfit: partOf(item, worn) };
}

export function withVariant(look: Look, layer: "outfit" | "hair", variant: string): Look {
  const part = look[layer];
  return part ? { ...look, [layer]: { ...part, variant } } : look;
}

export function randomLook(random: () => number = Math.random): Look {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  const part = (layer: LookLayer) => {
    const item = pick(stylesOf(layer));
    return partOf(item, item.variants.length > 0 ? pick(item.variants) : undefined);
  };
  return { body: { itemKey: pick(stylesOf("body")).itemKey }, outfit: part("outfit"), hair: part("hair") };
}

export function sameLook(a: Look, b: Look): boolean {
  const key = (look: Look) =>
    [
      look.body.itemKey,
      look.outfit.itemKey,
      look.outfit.variant,
      look.hair?.itemKey,
      look.hair?.variant,
    ].join("|");
  return key(a) === key(b);
}
