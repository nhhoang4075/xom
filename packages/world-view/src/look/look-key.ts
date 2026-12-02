import { fnv1a } from "@xom/core/rules/look";
import type { Look, LookPart } from "@xom/protocol";

export const LOOK_KEY_PREFIX = "look:";

const part = (p: LookPart | null) => (p === null ? null : { itemKey: p.itemKey, variant: p.variant });

export function canonicalLook(look: Look): string {
  return JSON.stringify({
    body: { itemKey: look.body.itemKey },
    outfit: part(look.outfit),
    hair: part(look.hair),
  });
}

export function lookKey(look: Look): string {
  return LOOK_KEY_PREFIX + fnv1a(canonicalLook(look));
}
