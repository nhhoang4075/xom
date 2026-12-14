import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import { getWearable } from "#src/catalog/wearables.ts";
import { checkLook, defaultLook, fnv1a } from "#src/rules/look.ts";

const USER = "0194d6c0-0000-7000-8000-000000000001";
const VALID: Look = {
  body: { itemKey: "body_02" },
  outfit: { itemKey: "outfit_01", variant: "10" },
  hair: { itemKey: "hair_26", variant: "07" },
};

describe("fnv1a", () => {
  test("matches the published 32-bit FNV-1a test vectors", () => {
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
    expect(fnv1a("foobar")).toBe("bf9cf968");
  });
});

describe("defaultLook (spec/13 §6)", () => {
  test("a new account only ever gets free styles", () => {
    for (let i = 0; i < 300; i++) {
      const look = defaultLook(`019a2b3c-4d5e-7f60-8a1b-2c3d4e5f6${String(i).padStart(3, "0")}`);
      for (const part of [look.body, look.outfit, look.hair])
        expect([part?.itemKey, getWearable(part?.itemKey ?? "")?.price]).toEqual([part?.itemKey, 0]);
    }
  });

  test("is the same for the same user, and is a valid look of free items", () => {
    expect(defaultLook(USER)).toEqual(defaultLook(USER));
    const look = defaultLook(USER);
    expect(checkLook(look, USER).issues).toEqual([]);
    for (const part of [look.body, look.outfit, look.hair ?? look.outfit])
      expect(getWearable(part.itemKey)?.price).toBe(0);
  });

  test("differs between users so that a crowd does not look identical", () => {
    const looks = new Set(
      Array.from({ length: 100 }, (_, i) =>
        JSON.stringify(defaultLook(`${USER.slice(0, -3)}${String(i).padStart(3, "0")}`)),
      ),
    );
    expect(looks.size).toBeGreaterThan(50);
  });
});

describe("checkLook (spec/13 §6)", () => {
  test("a valid look comes back unchanged without issues", () => {
    expect(checkLook(VALID, USER)).toEqual({ look: VALID, issues: [] });
  });

  test("no hair is a valid look", () => {
    expect(checkLook({ ...VALID, hair: null }, USER)).toEqual({ look: { ...VALID, hair: null }, issues: [] });
  });

  test("an item that does not exist is replaced by the default of its layer", () => {
    const check = checkLook({ ...VALID, outfit: { itemKey: "outfit_06", variant: "01" } }, USER);
    expect(check.issues).toEqual([{ layer: "outfit", reason: "unknown_item" }]);
    expect(check.look.outfit).toEqual(defaultLook(USER).outfit);
    expect(check.look.body).toEqual(VALID.body);
  });

  test("a furniture item is not a wearable", () => {
    const check = checkLook({ ...VALID, body: { itemKey: "whiteboard" } }, USER);
    expect(check.issues).toEqual([{ layer: "body", reason: "not_wearable" }]);
    expect(check.look.body).toEqual(defaultLook(USER).body);
  });

  test("an item of another layer is refused", () => {
    const check = checkLook({ ...VALID, hair: { itemKey: "outfit_01", variant: "01" } }, USER);
    expect(check.issues).toEqual([{ layer: "hair", reason: "wrong_layer" }]);
    expect(check.look.hair).toEqual(defaultLook(USER).hair);
  });

  test("a variant the style does not have is refused", () => {
    expect(checkLook({ ...VALID, outfit: { itemKey: "outfit_01", variant: "11" } }, USER).issues).toEqual([
      { layer: "outfit", reason: "unknown_variant" },
    ]);
    expect(checkLook({ ...VALID, hair: { itemKey: "hair_26", variant: "08" } }, USER).issues).toEqual([
      { layer: "hair", reason: "unknown_variant" },
    ]);
  });

  test("several wrong parts are all replaced and all reported, in layer order", () => {
    const check = checkLook(
      {
        body: { itemKey: "nope" },
        outfit: { itemKey: "outfit_01", variant: "99" },
        hair: { itemKey: "x_01", variant: "01" },
      },
      USER,
    );
    expect(check.issues.map((issue) => issue.layer)).toEqual(["body", "outfit", "hair"]);
    expect(check.look).toEqual(defaultLook(USER));
  });

  describe("items with a price", () => {
    const priced = (itemKey: string) => {
      const item = getWearable(itemKey);
      return item && itemKey === "hair_26" ? { ...item, price: 60 } : item;
    };

    test("must be in the owned items", () => {
      const check = checkLook(VALID, USER, { owned: new Set(["outfit_01"]), find: priced });
      expect(check.issues).toEqual([{ layer: "hair", reason: "not_owned" }]);
      expect(check.look.hair).toEqual(defaultLook(USER).hair);
    });

    test("pass when owned", () => {
      expect(checkLook(VALID, USER, { owned: new Set(["hair_26"]), find: priced })).toEqual({
        look: VALID,
        issues: [],
      });
    });

    test("are not checked for ownership when no owned set is given", () => {
      expect(checkLook(VALID, USER, { find: priced }).issues).toEqual([]);
    });
  });
});
