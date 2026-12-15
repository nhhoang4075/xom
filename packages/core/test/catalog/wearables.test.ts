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

  test("bodies and the starter set are free, and paid styles cost 30 to 150 Xu", () => {
    const free = (layer: string) => itemsOf(layer).filter((item) => item.price === 0);
    expect(free("body")).toHaveLength(3);
    expect(free("outfit").length).toBeGreaterThanOrEqual(4);
    expect(free("hair").length).toBeGreaterThanOrEqual(8);
    for (const item of WEARABLE_ITEMS.filter((item) => item.price !== 0)) {
      expect(item.price).toBeGreaterThanOrEqual(30);
      expect(item.price).toBeLessThanOrEqual(150);
    }
  });

  test("every price matches the price list in spec/13 §7", async () => {
    const spec = await Bun.file(new URL("../../../../spec/13-avatar.md", import.meta.url)).text();
    const section = spec.slice(spec.indexOf("## 7."), spec.indexOf("## 8."));
    const listed = new Map<string, number>();
    const styleOf = (key: string) => Number(key.slice(key.lastIndexOf("_") + 1));
    for (const row of section.split("\n")) {
      const cells = row.split("|").map((cell) => cell.trim());
      const price = Number(cells[2]);
      if (cells.length < 4 || !/^\d+$/.test(cells[2] ?? "")) continue;
      for (const part of (cells[1] ?? "").split(",")) {
        const keys = [...part.matchAll(/`([a-z]+_\d{2})`/g)].map((match) => match[1] as string);
        const [from, to] = keys;
        if (from && to && part.includes(" to ")) {
          const layer = from.slice(0, from.lastIndexOf("_"));
          for (const item of itemsOf(layer))
            if (styleOf(item.itemKey) >= styleOf(from) && styleOf(item.itemKey) <= styleOf(to))
              listed.set(item.itemKey, price);
        } else for (const key of keys) listed.set(key, price);
      }
    }
    expect(new Set(listed.keys())).toEqual(new Set(WEARABLE_ITEMS.map((item) => item.itemKey)));
    expect(Object.fromEntries(WEARABLE_ITEMS.map((item) => [item.itemKey, item.price]))).toEqual(
      Object.fromEntries(listed),
    );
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
