import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FURNITURE_ITEMS } from "@xom/core/catalog/items";
import { placementColliders } from "@xom/core/rules/item-placement";
import { PNG } from "pngjs";
import {
  SPACE_ITEM_ART,
  spaceItemArtOf,
  spaceItemFrame,
  spaceItemSheetPath,
  standingArt,
} from "#src/scene/space-item-art.ts";

describe("spaceItemFrame", () => {
  const radio = spaceItemArtOf("radio");
  if (!radio) throw new Error("Missing radio art");

  test("an idle item shows its rest frame", () => {
    expect(spaceItemFrame(radio, false, 0)).toBe(0);
    expect(spaceItemFrame(radio, false, 12345)).toBe(0);
  });

  test("an active radio loops 8 music frames at 125 ms each", () => {
    expect(spaceItemFrame(radio, true, 0)).toBe(1);
    expect(spaceItemFrame(radio, true, 124)).toBe(1);
    expect(spaceItemFrame(radio, true, 125)).toBe(2);
    expect(spaceItemFrame(radio, true, 7 * 125)).toBe(8);
    expect(spaceItemFrame(radio, true, 8 * 125)).toBe(1);
  });

  test("every registered item has a unique key", () => {
    const keys = SPACE_ITEM_ART.map((a) => a.itemKey);
    expect(new Set(keys).size).toBe(keys.length);
  });
});

describe("placed space item art", () => {
  test("every item that can be bought and placed has art", () => {
    const placeable = FURNITURE_ITEMS.filter((item) => item.price !== null && placementColliders(item));
    expect(placeable.length).toBeGreaterThan(0);
    for (const item of placeable)
      expect([item.itemKey, !!spaceItemArtOf(item.itemKey)]).toEqual([item.itemKey, true]);
  });

  test("each sheet holds its state columns and direction rows", () => {
    for (const art of SPACE_ITEM_ART) {
      const png = PNG.sync.read(
        readFileSync(join(import.meta.dir, "../..", spaceItemSheetPath(art.itemKey))),
      );
      expect([art.itemKey, png.width, png.height]).toEqual([
        art.itemKey,
        art.columns * art.frame.w,
        art.dirs.length * art.frame.h,
      ]);
    }
  });

  test("pictures have the sizes of spec/12 §7.1 in tiles", () => {
    const tiles = (key: string) => {
      const frame = spaceItemArtOf(key)?.frame;
      return frame && [frame.w / 16, frame.h / 16];
    };
    expect(tiles("potted_plant")).toEqual([1, 2]);
    expect(tiles("big_plant")).toEqual([2, 3]);
    expect(tiles("floor_lamp")).toEqual([1, 2]);
    expect(tiles("bench")).toEqual([2, 1]);
    expect(tiles("sofa")).toEqual([2, 2]);
    expect(tiles("rug")).toEqual([2, 2]);
    expect(tiles("whiteboard")).toEqual([2, 2]);
    expect(tiles("note_board")).toEqual([1, 2]);
  });

  test("a sofa facing up uses its second row; other directions fall back to the first", () => {
    const sofa = spaceItemArtOf("sofa");
    if (!sofa) throw new Error("Missing sofa art");
    expect(spaceItemFrame(sofa, false, 0, "down")).toBe(0);
    expect(spaceItemFrame(sofa, false, 0, "up")).toBe(1);
    expect(spaceItemFrame(sofa, false, 0, "left")).toBe(0);
  });

  test("only the built-in radio is raised onto its table", () => {
    const radio = spaceItemArtOf("radio");
    if (!radio) throw new Error("Missing radio art");
    expect(standingArt(radio, false).liftPx).toBe(0);
    expect(standingArt(radio, true)).toMatchObject({ liftPx: 10, sortOffsetPx: 40, layer: 1 });
    expect(standingArt(radio, true).shadow).toBeUndefined();
  });
});
