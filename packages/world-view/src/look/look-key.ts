import type { Look, LookPart } from "@xom/protocol";

/** FNV-1a 32 bit của chuỗi (theo đơn vị mã UTF-16), dạng 8 chữ số hex. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}

const canonicalPart = (p: LookPart | null) => (p ? [p.itemKey, p.variant ?? null] : null);

/**
 * Khoá cache texture của một diện mạo (spec/13 mục 6): `look:` + fnv1a của JSON chuẩn hoá.
 * Thứ tự lớp cố định nên hai Look giống nhau luôn ra cùng khoá, bất kể thứ tự khoá trong JSON gốc.
 */
export function lookKey(look: Look): string {
  const canonical = [
    look.v,
    canonicalPart(look.body),
    canonicalPart(look.hair),
    canonicalPart(look.outfit),
    canonicalPart(look.accessory),
  ];
  return `look:${fnv1a(JSON.stringify(canonical))}`;
}
