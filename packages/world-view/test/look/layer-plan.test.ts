import { describe, expect, test } from "bun:test";
import type { Look } from "@xom/protocol";
import { layerPlan } from "#src/look/layer-plan.ts";

const FULL: Look = {
  body: { itemKey: "body_02" },
  outfit: { itemKey: "outfit_01", variant: "10" },
  hair: { itemKey: "hair_26", variant: "07" },
};

const filesOf = (look: Look) => layerPlan(look).map((draw) => draw.file);

describe("layer order (spec/13 §4)", () => {
  test("three steps: body, outfit, hair", () => {
    expect(filesOf(FULL)).toEqual(["body/body-02.png", "outfit/outfit-01-10.png", "hair/hair-26-07.png"]);
    expect(layerPlan(FULL).map((draw) => draw.layer)).toEqual(["body", "outfit", "hair"]);
  });
  test("the step number is the position in the three steps", () => {
    expect(layerPlan(FULL).map((draw) => draw.step)).toEqual([1, 2, 3]);
  });
  test("a bald look draws no hair step", () => {
    expect(layerPlan({ ...FULL, hair: null }).map((draw) => [draw.step, draw.file])).toEqual([
      [1, "body/body-02.png"],
      [2, "outfit/outfit-01-10.png"],
    ]);
  });
  test("sheet files are layer/layer-style-variant.png, and body has no variant (spec/13 §9)", () => {
    expect(filesOf({ ...FULL, outfit: { itemKey: "outfit_21", variant: "04" } })).toContain(
      "outfit/outfit-21-04.png",
    );
    expect(filesOf({ ...FULL, body: { itemKey: "body_03" } })[0]).toBe("body/body-03.png");
  });
});
