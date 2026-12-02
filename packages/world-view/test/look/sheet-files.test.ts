import { describe, expect, test } from "bun:test";
import { catalogSheetFiles, sheetFile } from "#src/look/sheet-files.ts";

describe("sheet files (spec/13 §9)", () => {
  test("body, outfit and hair sheets are named layer-style-variant.png", () => {
    expect(sheetFile("body", "body_01", undefined)).toBe("body/body-01.png");
    expect(sheetFile("outfit", "outfit_07", "03")).toBe("outfit/outfit-07-03.png");
    expect(sheetFile("hair", "hair_26", "07")).toBe("hair/hair-26-07.png");
  });
  test("the catalog list has one file per body and one per variant of each style, without repeats", () => {
    const files = catalogSheetFiles();
    expect(files).toContain("body/body-03.png");
    expect(files).toContain("outfit/outfit-01-10.png");
    expect(files).toContain("hair/hair-26-07.png");
    expect(files).not.toContain("outfit/outfit-01-11.png");
    expect(files).not.toContain("hair/hair-05-01.png");
    expect(new Set(files).size).toBe(files.length);
  });
});
