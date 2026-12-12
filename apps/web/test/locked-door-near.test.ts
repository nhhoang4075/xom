import { describe, expect, test } from "bun:test";
import type { MapDoor } from "@xom/core/sim";
import { lockedDoorNear } from "#src/lib/world/locked-door-near.ts";

const door: MapDoor = {
  doorKey: "door-a",
  zoneKey: "room-a",
  areaKey: null,
  triggers: [{ type: "rect", x: 100, y: 100, w: 32, h: 32 }],
};

const locked = (zoneKey: string) => zoneKey === "room-a";

describe("lockedDoorNear", () => {
  test("finds the door when standing inside its trigger in the locked own room", () => {
    expect(lockedDoorNear([door], 110, 120, 0, locked, "room-a")).toEqual({
      doorKey: "door-a",
      zoneKey: "room-a",
    });
  });

  test("ignores a far position, another room and an unlocked room", () => {
    expect(lockedDoorNear([door], 400, 400, 0, locked, "room-a")).toBeNull();
    expect(lockedDoorNear([door], 110, 120, 0, locked, "room-b")).toBeNull();
    expect(lockedDoorNear([door], 110, 120, 0, () => false, "room-a")).toBeNull();
  });
});
