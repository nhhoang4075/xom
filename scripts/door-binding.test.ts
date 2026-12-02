import { describe, expect, test } from "bun:test";
import { deriveDoorBindings } from "./door-binding.ts";

const circle = (x: number, y: number, r: number) => ({ type: "circle" as const, x, y, r });
const zone = (mapKey: string, tx: number, ty: number, tw: number, th: number) => ({
  mapKey,
  rect: { tx, ty, tw, th },
});

describe("deriveDoorBindings", () => {
  const areas = [{ areaKey: "hall", gates: [{ tx: 10, ty: 10, tw: 2, th: 2 }] }];

  test("binds the area whose gate contains the trigger centre and the zone within reach", () => {
    const out = deriveDoorBindings([{ doorKey: "door:hall", trigger: circle(352, 352, 80) }], areas, [
      zone("room", 12, 10, 4, 4),
      zone("far", 40, 40, 2, 2),
    ]);
    expect(out).toEqual([{ doorKey: "door:hall", areaKey: "hall", zoneKey: "room" }]);
  });

  test("a door with nothing around it binds to nothing", () => {
    const out = deriveDoorBindings([{ doorKey: "door:lone", trigger: circle(1000, 1000, 80) }], areas, []);
    expect(out).toEqual([{ doorKey: "door:lone", areaKey: null, zoneKey: null }]);
  });

  test("a door without a trigger binds to nothing", () => {
    const out = deriveDoorBindings([{ doorKey: "door:x", trigger: undefined }], areas, [
      zone("a", 0, 0, 5, 5),
    ]);
    expect(out).toEqual([{ doorKey: "door:x", areaKey: null, zoneKey: null }]);
  });

  test("two zones within reach fail with a clear message", () => {
    expect(() =>
      deriveDoorBindings(
        [{ doorKey: "door:two", trigger: circle(100, 100, 80) }],
        [],
        [zone("a", 4, 0, 2, 6), zone("b", 0, 4, 6, 2)],
      ),
    ).toThrow(/door:two: 2 zones lie within the reach .* \(a, b\)/);
  });

  test("two areas whose gates contain the centre fail", () => {
    expect(() =>
      deriveDoorBindings(
        [{ doorKey: "door:two", trigger: circle(48, 48, 80) }],
        [
          { areaKey: "a", gates: [{ tx: 0, ty: 0, tw: 3, th: 3 }] },
          { areaKey: "b", gates: [{ tx: 1, ty: 1, tw: 3, th: 3 }] },
        ],
        [],
      ),
    ).toThrow(/door:two: 2 areas have a gate containing/);
  });

  test("a gate within reach that does not contain the centre fails instead of binding to nothing", () => {
    expect(() =>
      deriveDoorBindings([{ doorKey: "door:near", trigger: circle(400, 352, 80) }], areas, []),
    ).toThrow(
      /door:near: no area gate contains its trigger centre, but the gate of hall lies within its reach/,
    );
  });
});
