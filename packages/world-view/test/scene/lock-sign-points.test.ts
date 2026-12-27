import { expect, test } from "bun:test";
import { lockSignPoints } from "#src/scene/lock-sign-points.ts";

const map = {
  itemKinds: [{ key: "door", frame: { w: 32, h: 48 } }],
  items: [
    { key: "door", x: 192, y: 480, doorKey: "door:meeting-a" },
    { key: "door", x: 608, y: 480, doorKey: "door:meeting-b" },
    { key: "door", x: 900, y: 480, doorKey: "door:pantry" },
  ],
} as unknown as Parameters<typeof lockSignPoints>[0];

test("a lock sign hangs on the wall right of each meeting room door", () => {
  const doors = [
    { doorKey: "door:meeting-a", zoneKey: "meeting-a" },
    { doorKey: "door:meeting-b", zoneKey: "meeting-b" },
    { doorKey: "door:pantry", zoneKey: "pantry" },
  ];
  expect(lockSignPoints(map, doors)).toEqual([
    { mapKey: "meeting-a", x: 304, y: 440, floor: 480 },
    { mapKey: "meeting-b", x: 720, y: 440, floor: 480 },
  ]);
});
