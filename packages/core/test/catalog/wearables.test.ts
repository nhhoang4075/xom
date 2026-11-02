import { describe, expect, test } from "bun:test";
import { LOOK_LAYERS } from "@xom/protocol/enums";
import {
  DEFAULT_LOOK,
  getWearable,
  OPTIONAL_LAYERS,
  variantKeys,
  WEARABLE_ITEMS,
} from "#src/catalog/wearables.ts";

describe("variantKeys", () => {
  test("two-digit, 1-based, in order", () => {
    expect(variantKeys(3)).toEqual(["01", "02", "03"]);
    expect(variantKeys(0)).toEqual([]);
    expect(variantKeys(10).at(-1)).toBe("10");
  });
});

describe("wearable catalog", () => {
  test("itemKeys are unique and layers are known", () => {
    const keys = WEARABLE_ITEMS.map((i) => i.itemKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const i of WEARABLE_ITEMS) expect(LOOK_LAYERS).toContain(i.layer);
  });

  test("every itemKey is prefixed by its layer and has a valid default variant", () => {
    for (const i of WEARABLE_ITEMS) {
      expect(i.itemKey.startsWith(`${i.layer}_`)).toBe(true);
      expect(i.defaultVariant).toBe(i.variants[0] ?? null);
      expect(new Set(i.variants).size).toBe(i.variants.length);
    }
  });

  test("v1 counts match the exported sheets (spec/13 mục 7): 3 body, 168 hair, 53 outfit", () => {
    const sheets = (layer: string) =>
      WEARABLE_ITEMS.filter((i) => i.layer === layer).reduce((n, i) => n + Math.max(i.variants.length, 1), 0);
    expect(sheets("body")).toBe(3);
    expect(sheets("hair")).toBe(168);
    expect(sheets("outfit")).toBe(53);
  });

  test("v1 is free: every item costs 0", () => {
    expect(WEARABLE_ITEMS.every((i) => i.price === 0)).toBe(true);
  });

  test("default look points at existing items and variants", () => {
    for (const [layer, part] of Object.entries(DEFAULT_LOOK)) {
      if (layer === "v" || part === null) continue;
      const { itemKey, variant } = part as { itemKey: string; variant?: string };
      const item = getWearable(itemKey);
      expect<string | undefined>(item?.layer).toBe(layer);
      if (variant) expect(item?.variants.includes(variant)).toBe(true);
    }
    expect(OPTIONAL_LAYERS).not.toContain("outfit");
  });
});
