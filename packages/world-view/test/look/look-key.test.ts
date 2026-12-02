import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import { lookKey } from "#src/look/look-key.ts";

const BASE: Look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

describe("lookKey (spec/13 §6)", () => {
  test("is look: followed by 8 hex digits", () => {
    expect(lookKey(BASE)).toMatch(/^look:[0-9a-f]{8}$/);
  });
  test("two people with the same look share one key, whatever the order of the fields", () => {
    expect(lookKey({ ...BASE })).toBe(lookKey(BASE));
    expect(lookKey({ hair: BASE.hair, outfit: BASE.outfit, body: BASE.body })).toBe(lookKey(BASE));
  });
  test("a different item, variant or no hair gives a different key", () => {
    const keys = [
      lookKey(BASE),
      lookKey({ ...BASE, body: { itemKey: "body_02" } }),
      lookKey({ ...BASE, outfit: { itemKey: "outfit_02", variant: "01" } }),
      lookKey({ ...BASE, outfit: { itemKey: "outfit_01", variant: "02" } }),
      lookKey({ ...BASE, hair: { itemKey: "hair_02", variant: "01" } }),
      lookKey({ ...BASE, hair: { itemKey: "hair_01", variant: "02" } }),
      lookKey({ ...BASE, hair: null }),
    ];
    expect(new Set(keys).size).toBe(keys.length);
  });
});
