import { describe, expect, test } from "bun:test";
import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import type { Look } from "@xom/protocol";
import { bakeLook } from "#src/look/bake.ts";
import { BUILT_SHEET, sheetHeight, sheetWidth } from "#src/look/layout.ts";
import { lookKey } from "#src/look/look-key.ts";
import { blankRgba } from "#src/look/rgba.ts";
import { lookSheetRefs } from "#src/look/sheet-refs.ts";

const look: Look = {
  v: 1,
  body: { itemKey: "body_02" },
  hair: { itemKey: "hair_15", variant: "05" },
  outfit: { itemKey: "outfit_03", variant: "02" },
  accessory: null,
};

describe("lookSheetRefs", () => {
  test("lists sheets bottom to top with the file names of spec/13 mục 9", () => {
    expect(lookSheetRefs(look).map((r) => r.path)).toEqual([
      "body/body-02.png",
      "outfit/outfit-03-02.png",
      "hair/hair-15-05.png",
    ]);
  });

  test("skips empty layers", () => {
    expect(lookSheetRefs({ ...look, hair: null }).map((r) => r.layer)).toEqual(["body", "outfit"]);
  });

  test("rejects unknown items, wrong layer and unknown variants", () => {
    expect(() => lookSheetRefs({ ...look, outfit: { itemKey: "outfit_99", variant: "01" } })).toThrow(
      /không thuộc/,
    );
    expect(() => lookSheetRefs({ ...look, outfit: { itemKey: "hair_01", variant: "01" } })).toThrow(
      /không thuộc/,
    );
    expect(() => lookSheetRefs({ ...look, outfit: { itemKey: "outfit_04", variant: "04" } })).toThrow(
      /biến thể/,
    );
    expect(() => lookSheetRefs({ ...look, outfit: { itemKey: "outfit_04" } })).toThrow(/biến thể/);
  });

  test("the default look resolves", () => {
    expect(lookSheetRefs(DEFAULT_LOOK)).toHaveLength(3);
  });
});

describe("lookKey", () => {
  test("is stable and prefixed", () => {
    expect(lookKey(look)).toBe(lookKey({ ...look }));
    expect(lookKey(look)).toMatch(/^look:[0-9a-f]{8}$/);
  });

  test("differs when any part or variant differs", () => {
    const keys = new Set([
      lookKey(look),
      lookKey({ ...look, hair: { itemKey: "hair_15", variant: "06" } }),
      lookKey({ ...look, hair: null }),
      lookKey({ ...look, body: { itemKey: "body_03" } }),
    ]);
    expect(keys.size).toBe(4);
  });
});

describe("bakeLook", () => {
  test("loads each sheet once per layer and returns a built-size sheet", async () => {
    const asked: string[] = [];
    const out = await bakeLook(look, async (path) => {
      asked.push(path);
      return blankRgba(sheetWidth(BUILT_SHEET), sheetHeight(BUILT_SHEET));
    });
    expect(asked).toEqual(["body/body-02.png", "outfit/outfit-03-02.png", "hair/hair-15-05.png"]);
    expect([out.width, out.height]).toEqual([192, 832]);
  });
});
