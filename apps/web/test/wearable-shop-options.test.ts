import { describe, expect, test } from "bun:test";
import type { WearableItem } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { coinsShort, formatCoins } from "#src/lib/look/coins.ts";
import { collectionStyles, shopStyles, unownedParts, wearableStyles } from "#src/lib/look/look-options.ts";

function item(itemKey: string, price: number, retired = false): WearableItem {
  const layer = itemKey.split("_")[0] as WearableItem["layer"];
  return {
    itemKey,
    kind: "wearable",
    name: itemKey,
    price,
    priority: "P1",
    layer,
    variants: layer === "body" ? [] : ["01", "02"],
    source: "limezu",
    ...(retired ? { retired: true } : {}),
  };
}

const CATALOG = [
  item("body_01", 0),
  item("hair_01", 0),
  item("hair_02", 80),
  item("hair_03", 120),
  item("hair_04", 60, true),
  item("hair_05", 0, true),
  item("outfit_01", 0),
  item("outfit_02", 150),
];

const keys = (list: readonly WearableItem[]) => list.map((entry) => entry.itemKey);

describe("wearable shop options", () => {
  const owned = new Set(["hair_02", "hair_04"]);

  test("the look tab shows free styles and owned paid styles, retired ones included", () => {
    expect(keys(wearableStyles("hair", owned, CATALOG))).toEqual(["hair_01", "hair_02", "hair_04"]);
  });

  test("the collection shows only owned paid styles", () => {
    expect(keys(collectionStyles("hair", owned, CATALOG))).toEqual(["hair_02", "hair_04"]);
    expect(keys(collectionStyles("outfit", owned, CATALOG))).toEqual([]);
  });

  test("the shop shows paid styles not owned and not retired", () => {
    expect(keys(shopStyles("hair", owned, CATALOG))).toEqual(["hair_03"]);
    expect(keys(shopStyles("outfit", owned, CATALOG))).toEqual(["outfit_02"]);
    expect(keys(shopStyles("body", owned, CATALOG))).toEqual([]);
  });

  test("a look lists the paid parts the user does not own, in layer order", () => {
    const look: Look = {
      body: { itemKey: "body_01" },
      outfit: { itemKey: "outfit_02", variant: "02" },
      hair: { itemKey: "hair_03", variant: "01" },
    };
    expect(keys(unownedParts(look, owned, CATALOG))).toEqual(["outfit_02", "hair_03"]);
    expect(
      keys(
        unownedParts(
          { ...look, outfit: { itemKey: "outfit_01", variant: "01" }, hair: null },
          owned,
          CATALOG,
        ),
      ),
    ).toEqual([]);
  });

  test("coins read in Vietnamese format and the shortfall never goes below zero", () => {
    expect(formatCoins(1240)).toBe("1.240");
    expect(coinsShort(60, 80)).toBe(20);
    expect(coinsShort(100, 80)).toBe(0);
  });
});
