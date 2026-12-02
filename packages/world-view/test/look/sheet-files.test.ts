import { describe, expect, test } from "bun:test";
import { catalogSheetFiles, sheetFile } from "#src/look/sheet-files.ts";

describe("sheet files (spec/13 §9)", () => {
  test("hair_bob lives at hair/hair-bob.png", () => {
    expect(sheetFile("hair", "hair_bob", false)).toBe("hair/hair-bob.png");
  });
  test("the back part adds -back before the extension", () => {
    expect(sheetFile("hair", "hair_long", true)).toBe("hair/hair-long-back.png");
  });
  test("the catalog list has a back sheet for hasBack items and nothing for skin", () => {
    const files = catalogSheetFiles();
    expect(files).toContain("hair/hair-long-back.png");
    expect(files).toContain("accessory/acc-backpack-back.png");
    expect(files).not.toContain("hair/hair-short-back.png");
    expect(files.some((f) => f.startsWith("skin/"))).toBe(false);
    expect(new Set(files).size).toBe(files.length);
  });
});
