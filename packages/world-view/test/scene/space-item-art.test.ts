import { describe, expect, test } from "bun:test";
import { SPACE_ITEM_ART, spaceItemArtOf, spaceItemFrame } from "#src/scene/space-item-art.ts";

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
