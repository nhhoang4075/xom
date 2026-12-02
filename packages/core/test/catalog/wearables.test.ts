import { describe, expect, test } from "bun:test";
import { LOOK_LAYERS } from "@xom/protocol/enums";
import { getWearable, OPTIONAL_LAYERS, WEARABLE_ITEMS } from "#src/catalog/wearables.ts";

const itemsOf = (layer: string) => WEARABLE_ITEMS.filter((item) => item.layer === layer);

describe("wearable catalog (spec/13 §4, §7)", () => {
  test("the layers are body, outfit and hair in draw order", () => {
    expect([...LOOK_LAYERS]).toEqual(["body", "outfit", "hair"]);
    expect(new Set(WEARABLE_ITEMS.map((item) => item.layer))).toEqual(new Set(LOOK_LAYERS));
  });

  test("only hair may be left empty", () => {
    expect([...OPTIONAL_LAYERS]).toEqual(["hair"]);
  });

  test("an item key is the layer and the style number, and no key repeats", () => {
    for (const item of WEARABLE_ITEMS) {
      expect(item.kind).toBe("wearable");
      expect(item.itemKey).toMatch(new RegExp(`^${item.layer}_[0-9]{2}$`));
    }
    expect(new Set(WEARABLE_ITEMS.map((item) => item.itemKey)).size).toBe(WEARABLE_ITEMS.length);
  });

  test("every item is free until the owner sets prices", () => {
    expect(WEARABLE_ITEMS.every((item) => item.price === 0)).toBe(true);
  });

  test("body has the three skin tones and no variant", () => {
    expect(itemsOf("body").map((item) => item.itemKey)).toEqual(["body_01", "body_02", "body_03"]);
    expect(itemsOf("body").every((item) => item.variants.length === 0)).toBe(true);
  });

  test("outfit and hair styles have variants numbered from 01 without gaps", () => {
    for (const item of [...itemsOf("outfit"), ...itemsOf("hair")]) {
      expect(item.variants.length).toBeGreaterThan(0);
      expect(item.variants).toEqual(item.variants.map((_, index) => String(index + 1).padStart(2, "0")));
    }
  });

  test("getWearable finds a style by key and knows nothing else", () => {
    expect(getWearable("outfit_01")?.layer).toBe("outfit");
    expect(getWearable("outfit_06")).toBeUndefined();
    expect(getWearable("whiteboard")).toBeUndefined();
  });
});
