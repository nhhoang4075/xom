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

  test("an outfit keeps its own colour while hair colour follows to other styles", () => {
    const [first, second] = stylesOf("outfit").filter((item) => item.variants.length > 1);
    if (!first || !second) throw new Error("need two outfits with colours");
    const worn = withVariant(withStyle(base, "outfit", first), "outfit", first.variants[1] as string);
    expect(withStyle(worn, "outfit", second).outfit.variant).toBe(second.variants[0] as string);
    expect(withStyle(worn, "outfit", second, second.variants[1]).outfit.variant).toBe(
      second.variants[1] as string,
    );
    expect(withStyle(worn, "outfit", first).outfit.variant).toBe(first.variants[1] as string);

    const hair = stylesOf("hair").find((item) => item.variants.length > 1);
    const other = stylesOf("hair").findLast((item) => item.variants.length > 1);
    if (!hair || !other) throw new Error("need hair with colours");
    const dyed = withVariant(withStyle(base, "hair", hair), "hair", hair.variants[1] as string);
    expect(withStyle(dyed, "hair", other).hair?.variant).toBe(hair.variants[1] as string);
  });

  test("only hair can be removed", () => {
    expect(withStyle(base, "hair", null).hair).toBeNull();
    expect(sameLook(withStyle(base, "outfit", null), base)).toBe(true);
  });
});
