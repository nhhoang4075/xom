import { describe, expect, test } from "bun:test";
import { DEFAULT_LOOK } from "@xom/core/catalog/wearables";
import { resolveLook } from "#src/shared/look.ts";

describe("resolveLook", () => {
  test("empty or missing look falls back to the default", () => {
    expect(resolveLook({})).toEqual(DEFAULT_LOOK);
    expect(resolveLook(null)).toEqual(DEFAULT_LOOK);
  });

  test("old flat eight-layer shape does not parse, so it is replaced as a whole", () => {
    const old = {
      body: "body_basic",
      skin: "skin_basic",
      hair: "hair_short",
      top: "top_tee",
      accessory: null,
    };
    expect(resolveLook(old)).toEqual(DEFAULT_LOOK);
  });

  test("a valid look is kept as is", () => {
    const look = {
      v: 1,
      body: { itemKey: "body_02" },
      hair: null,
      outfit: { itemKey: "outfit_03", variant: "02" },
      accessory: null,
    } as const;
    expect(resolveLook(look)).toEqual(look);
  });
});
