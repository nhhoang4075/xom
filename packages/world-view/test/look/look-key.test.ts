import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import { fnv1a, lookKey } from "#src/look/look-key.ts";
import { resolveLook } from "#src/look/resolve-look.ts";

const BASE: Look = {
  body: "body_basic",
  skin: "skin_basic",
  eyes: "eyes_round",
  hair: "hair_short",
  top: "top_tee",
  bottom: "bottom_jeans",
  shoes: "shoes_sneakers",
  accessory: null,
};

describe("fnv1a", () => {
  test("matches the published 32-bit FNV-1a test vectors", () => {
    expect(fnv1a("")).toBe("811c9dc5");
    expect(fnv1a("a")).toBe("e40c292c");
    expect(fnv1a("foobar")).toBe("bf9cf968");
  });
});

describe("lookKey (spec/13 §6)", () => {
  test("is look: followed by 8 hex digits", () => {
    expect(lookKey(resolveLook(BASE))).toMatch(/^look:[0-9a-f]{8}$/);
  });
  test("two people with the same look share one key", () => {
    expect(lookKey(resolveLook({ ...BASE }))).toBe(lookKey(resolveLook(BASE)));
  });
  test("a different item gives a different key", () => {
    expect(lookKey(resolveLook({ ...BASE, top: "top_shirt" }))).not.toBe(lookKey(resolveLook(BASE)));
    expect(lookKey(resolveLook({ ...BASE, accessory: "acc_glasses" }))).not.toBe(lookKey(resolveLook(BASE)));
  });
});

describe("resolveLook", () => {
  test("every part gets the default variant of its catalog item", () => {
    const look = resolveLook(BASE);
    expect(look.skin).toEqual({ itemKey: "skin_basic", variant: "tone_3" });
    expect(look.top).toEqual({ itemKey: "top_tee", variant: "blue" });
    expect(look.hair).toEqual({ itemKey: "hair_short", variant: "black" });
    expect(look.accessory).toBeNull();
  });
  test("an item with no palette has no variant, and an unknown item keeps only its key", () => {
    expect(resolveLook({ ...BASE, accessory: "acc_glasses" }).accessory).toEqual({ itemKey: "acc_glasses" });
    expect(resolveLook({ ...BASE, top: "top_unknown" }).top).toEqual({ itemKey: "top_unknown" });
  });
});
