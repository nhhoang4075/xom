import type { LookPart, ResolvedLook } from "#src/look/resolve-look.ts";

export const LOOK_KEY_PREFIX = "look:";

export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

const part = (p: LookPart | null) => (p === null ? null : { itemKey: p.itemKey, variant: p.variant });

export function canonicalLook(look: ResolvedLook): string {
  return JSON.stringify({
    v: look.v,
    body: part(look.body),
    skin: part(look.skin),
    eyes: part(look.eyes),
    hair: part(look.hair),
    top: part(look.top),
    bottom: part(look.bottom),
    shoes: part(look.shoes),
    accessory: part(look.accessory),
  });
}

export function lookKey(look: ResolvedLook): string {
  return LOOK_KEY_PREFIX + fnv1a(canonicalLook(look));
}
