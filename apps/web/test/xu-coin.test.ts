import { expect, test } from "bun:test";
import { XU_COIN_SPRITE } from "#src/components/xu-coin.tsx";

test("the coin sprite is 12 by 12 and its outline mirrors left to right", () => {
  expect(XU_COIN_SPRITE).toHaveLength(12);
  for (const row of XU_COIN_SPRITE) {
    expect(row).toHaveLength(12);
    const lead = row.length - row.replace(/^\.+/, "").length;
    const trail = row.length - row.replace(/\.+$/, "").length;
    expect(lead).toBe(trail);
  }
});
