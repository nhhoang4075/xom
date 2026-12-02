import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import { layerPlan } from "#src/look/layer-plan.ts";
import { resolveLook } from "#src/look/resolve-look.ts";

const FULL: Look = {
  body: "body_basic",
  skin: "skin_basic",
  eyes: "eyes_round",
  hair: "hair_long",
  top: "top_tee",
  bottom: "bottom_jeans",
  shoes: "shoes_sneakers",
  accessory: "acc_backpack",
};

const filesOf = (look: Look) => layerPlan(resolveLook(look)).map((draw) => draw.file);

describe("layer order (spec/13 §4)", () => {
  test("nine steps: hair back, accessory back, body, eyes, shoes, bottom, top, hair front, accessory front", () => {
    expect(filesOf(FULL)).toEqual([
      "hair/hair-long-back.png",
      "accessory/acc-backpack-back.png",
      "body/body-basic.png",
      "eyes/eyes-round.png",
      "shoes/shoes-sneakers.png",
      "bottom/bottom-jeans.png",
      "top/top-tee.png",
      "hair/hair-long.png",
      "accessory/acc-backpack.png",
    ]);
  });
  test("the step number is the position in the nine steps", () => {
    expect(layerPlan(resolveLook(FULL)).map((draw) => draw.step)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });
  test("an item without a back part draws no back step, and no accessory draws none", () => {
    const plan = layerPlan(resolveLook({ ...FULL, hair: "hair_short", accessory: null }));
    expect(plan.map((draw) => [draw.step, draw.file])).toEqual([
      [3, "body/body-basic.png"],
      [4, "eyes/eyes-round.png"],
      [5, "shoes/shoes-sneakers.png"],
      [6, "bottom/bottom-jeans.png"],
      [7, "top/top-tee.png"],
      [8, "hair/hair-short.png"],
    ]);
  });
  test("a full-body top hides the bottom", () => {
    const files = filesOf({ ...FULL, top: "top_dress" });
    expect(files).toContain("top/top-dress.png");
    expect(files.some((f) => f.startsWith("bottom/"))).toBe(false);
  });
  test("skin has no sheet of its own", () => {
    expect(filesOf(FULL).some((f) => f.startsWith("skin/"))).toBe(false);
  });
  test("sheet files are layer/item-key-kebab.png (spec/13 §9)", () => {
    expect(filesOf({ ...FULL, hair: "hair_bob" })).toContain("hair/hair-bob.png");
  });
});

describe("recolour channels and mirroring", () => {
  const draw = (look: Look, layer: string) =>
    layerPlan(resolveLook(look)).find((d) => d.layer === layer && !d.back);

  test("the body takes the skin ramp of the skin part", () => {
    expect(draw(FULL, "body")?.channels).toEqual([{ channel: "skin", variant: "tone_3" }]);
  });
  test("the eyes take the iris ramp and the hair ramp for the eyebrows", () => {
    expect(draw({ ...FULL, hair: "hair_short" }, "eyes")?.channels).toEqual([
      { channel: "iris", variant: "brown" },
      { channel: "hair", variant: "black" },
    ]);
  });
  test("clothes take the primary ramp of their variant", () => {
    expect(draw(FULL, "top")?.channels).toEqual([{ channel: "primary", variant: "blue" }]);
  });
  test("an item with a fixed colour has no channel", () => {
    expect(draw({ ...FULL, accessory: "acc_glasses" }, "accessory")?.channels).toEqual([]);
  });
  test("mirrorRight follows the catalog: on by default, off for an asymmetric item", () => {
    expect(draw(FULL, "top")?.mirrorRight).toBe(true);
    expect(draw({ ...FULL, hair: "hair_side_part" }, "hair")?.mirrorRight).toBe(false);
  });
});
