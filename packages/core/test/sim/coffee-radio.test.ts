import { expect, test } from "bun:test";
import type { SpaceItem } from "@xom/protocol";
import { coffeeRadioDistance, coffeeRadioPosition, coffeeRadioReaches } from "#src/sim/coffee-radio.ts";

const zoneId = "0198b000-0000-7000-8000-000000000004";
const radio: SpaceItem = {
  function: "radio",
  itemKey: "radio",
  spaceItemId: "0198b000-0000-7000-8000-000000000005",
  tx: 4,
  ty: 27,
  dir: "down",
  zoneId,
  builtin: true,
  stored: false,
  level: 1,
  placedBy: null,
  state: null,
};

test("radio distance applies only to an avatar on the ground in the same zone", () => {
  const center = coffeeRadioPosition(radio);
  expect(center).toEqual({ x: 144, y: 880 });
  if (!center) throw new Error("Missing position");
  const avatar = { ...center, x: center.x + 64, zoneId, elevation: 0 };
  expect(coffeeRadioDistance(radio, avatar)).toBe(64);
  expect(coffeeRadioDistance(radio, { ...avatar, zoneId: null })).toBe(Infinity);
  expect(coffeeRadioDistance(radio, { ...avatar, elevation: 1 })).toBe(Infinity);
});

test("a drawn reach on the radio table replaces the two tile circle while the radio is at home", () => {
  const center = coffeeRadioPosition(radio);
  if (!center) throw new Error("Missing position");
  const avatar = { x: center.x + 40, y: center.y + 1, zoneId, elevation: 0 };
  const drawn = [{ type: "rect" as const, x: center.x + 32, y: center.y - 8, w: 16, h: 16 }];
  expect(coffeeRadioReaches(radio, avatar, [])).toBe(true);
  expect(coffeeRadioReaches(radio, avatar, drawn)).toBe(true);
  expect(coffeeRadioReaches(radio, { ...avatar, x: center.x + 20 }, drawn)).toBe(false);
  expect(coffeeRadioReaches({ ...radio, tx: 9 }, avatar, drawn)).toBe(false);
});
