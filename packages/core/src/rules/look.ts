import type { Look, LookPart } from "@xom/protocol";
import { getFurniture } from "#src/catalog/items.ts";
import { getWearable, type LookLayer, WEARABLE_ITEMS, type WearableItem } from "#src/catalog/wearables.ts";

export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export type LookIssueReason =
  | "unknown_item"
  | "not_wearable"
  | "wrong_layer"
  | "unknown_variant"
  | "not_owned";

export interface LookIssue {
  layer: LookLayer;
  reason: LookIssueReason;
}

export interface LookCheck {
  look: Look;
  issues: LookIssue[];
}

export interface LookCheckOptions {
  owned?: ReadonlySet<string>;
  find?: (itemKey: string) => WearableItem | undefined;
}

type PartInput = { itemKey: string; variant?: string };

const isFree = (item: WearableItem) => item.price === 0 && item.retired !== true;

function pick<T>(list: readonly T[], seed: string): T {
  return list[Number.parseInt(fnv1a(seed), 16) % list.length] as T;
}

function pickItem(userId: string, layer: LookLayer): WearableItem {
  return pick(
    WEARABLE_ITEMS.filter((item) => item.layer === layer && isFree(item)),
    `${userId}:${layer}`,
  );
}

function pickPart(userId: string, layer: LookLayer): LookPart {
  const item = pickItem(userId, layer);
  return { itemKey: item.itemKey, variant: pick(item.variants, `${userId}:${layer}:variant`) };
}

function defaultParts(userId: string): { body: Look["body"]; outfit: LookPart; hair: LookPart } {
  return {
    body: { itemKey: pickItem(userId, "body").itemKey },
    outfit: pickPart(userId, "outfit"),
    hair: pickPart(userId, "hair"),
  };
}

export function defaultLook(userId: string): Look {
  return defaultParts(userId);
}

function issueOf(
  layer: LookLayer,
  part: PartInput,
  { owned, find = getWearable }: LookCheckOptions,
): LookIssueReason | null {
  const item = find(part.itemKey);
  if (!item) return getFurniture(part.itemKey) ? "not_wearable" : "unknown_item";
  if (item.layer !== layer) return "wrong_layer";
  const variantOk =
    item.variants.length === 0 ? part.variant === undefined : item.variants.includes(part.variant ?? "");
  if (!variantOk) return "unknown_variant";
  if (owned !== undefined && (item.price ?? 0) > 0 && !owned.has(item.itemKey)) return "not_owned";
  return null;
}

export function checkLook(look: Look, userId: string, options: LookCheckOptions = {}): LookCheck {
  const fallback = defaultParts(userId);
  const issues: LookIssue[] = [];
  const keep = <T extends PartInput>(layer: LookLayer, part: T, standIn: T): T => {
    const reason = issueOf(layer, part, options);
    if (reason === null) return part;
    issues.push({ layer, reason });
    return standIn;
  };
  return {
    look: {
      body: keep("body", look.body, fallback.body),
      outfit: keep("outfit", look.outfit, fallback.outfit),
      hair: look.hair === null ? null : keep("hair", look.hair, fallback.hair),
    },
    issues,
  };
}
