import { expect, test } from "bun:test";
import type { SpaceItem } from "@xom/protocol";
import { coffeeRadioDistance, coffeeRadioPosition } from "#src/sim/coffee-radio.ts";

const zoneId = "0198b000-0000-7000-8000-000000000004";
const radio: SpaceItem = {
  function: "radio",
  itemKey: "radio",
  spaceItemId: "0198b000-0000-7000-8000-000000000005",
  tx: 11,
  ty: 28,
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
  expect(center).toEqual({ x: 368, y: 912 });
  if (!center) throw new Error("Missing position");
  const avatar = { ...center, x: center.x + 64, zoneId, elevation: 0 };
  expect(coffeeRadioDistance(radio, avatar)).toBe(64);
  expect(coffeeRadioDistance(radio, { ...avatar, zoneId: null })).toBe(Infinity);
  expect(coffeeRadioDistance(radio, { ...avatar, elevation: 1 })).toBe(Infinity);
});
