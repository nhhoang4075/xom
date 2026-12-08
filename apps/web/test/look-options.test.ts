import { describe, expect, test } from "bun:test";
import { checkLook, defaultLook } from "@xom/core/rules/look";
import { randomLook, sameLook, stylesOf, withStyle, withVariant } from "#src/lib/look/look-options.ts";

const ME = "00000000-0000-4000-8000-000000000001";
const base = defaultLook(ME);

describe("look options", () => {
  test("every random look passes the server rules", () => {
    for (let i = 0; i < 50; i++) expect(checkLook(randomLook(), ME).issues).toEqual([]);
  });

  test("every style and colour that can be chosen passes the server rules", () => {
    for (const layer of ["body", "outfit", "hair"] as const)
      for (const item of stylesOf(layer)) {
        const look = withStyle(base, layer, item);
        expect(checkLook(look, ME).issues).toEqual([]);
        if (layer !== "body")
          for (const variant of item.variants)
            expect(checkLook(withVariant(look, layer, variant), ME).issues).toEqual([]);
      }
  });

  test("only hair can be removed", () => {
    expect(withStyle(base, "hair", null).hair).toBeNull();
    expect(sameLook(withStyle(base, "outfit", null), base)).toBe(true);
  });
});
