import { describe, expect, test } from "bun:test";
import { type FurnitureItem, getFurniture } from "@xom/core/catalog/items";
import { createMap, TEAM_OFFICE_MAP_DATA, TILE_PX } from "@xom/core/sim";
import type { SpaceItem } from "@xom/protocol";
import { footprintOnScreen, placingProblem, targetTile } from "#src/lib/world/item-placing.ts";

const TEMPLATE = "team_office";

function furniture(key: string): FurnitureItem {
  const item = getFurniture(key);
  if (!item) throw new Error(`Missing furniture: ${key}`);
  return item;
}

const problem = (
  key: string,
  tx: number,
  ty: number,
  spaceItems: readonly SpaceItem[] = [],
  dir: "down" | "up" | "left" = "down",
) =>
  placingProblem({
    map: createMap(TEAM_OFFICE_MAP_DATA),
    templateKey: TEMPLATE,
    item: furniture(key),
    position: { tx, ty, dir },
    spaceItems,
  });

const placed = (itemKey: string, tx: number, ty: number): SpaceItem => ({
  spaceItemId: "0198b000-0000-7000-8000-000000000050",
  itemKey,
  function: null,
  tx,
  ty,
  dir: "down",
  zoneId: null,
  stored: false,
  level: 1,
  builtin: false,
  placedBy: null,
  state: null,
});

describe("targetTile", () => {
  test("a wide item is centred on the pointer", () => {
    expect(
      targetTile(furniture("potted_plant"), { x: 24 * TILE_PX + 5, y: 17 * TILE_PX + 5 }, TEMPLATE),
    ).toEqual({
      tx: 24,
      ty: 17,
    });
    expect(targetTile(furniture("sofa"), { x: 25 * TILE_PX, y: 17 * TILE_PX + 5 }, TEMPLATE)).toEqual({
      tx: 24,
      ty: 17,
    });
  });

  test("a tap on the wall face picks the floor row at its foot", () => {
    expect(targetTile(furniture("painting"), { x: 9.5 * TILE_PX, y: 2.5 * TILE_PX }, TEMPLATE)).toEqual({
      tx: 9,
      ty: 4,
    });
  });
});

describe("placingProblem", () => {
  test("open lobby floor is fine; walls, doors and wrong directions are not", () => {
    expect(problem("sofa", 24, 17)).toBeNull();
    expect(problem("sofa", 24, 17, [], "up")).toBeNull();
    expect(problem("sofa", 24, 17, [], "left")).toBe("direction");
    expect(problem("sofa", 0, 17)).toBe("floor");
    expect(problem("potted_plant", 8, 20)).toBe("door");
  });

  test("another item takes its footprint", () => {
    expect(problem("potted_plant", 25, 17, [placed("sofa", 24, 17)])).toBe("overlap");
    expect(problem("potted_plant", 26, 17, [placed("sofa", 24, 17)])).toBeNull();
  });

  test("a wall item needs a wall and a projector needs a room", () => {
    expect(problem("painting", 24, 17)).toBe("wall");
    expect(problem("painting", 9, 4)).toBeNull();
    expect(problem("projector", 10, 15)).toBe("zone");
  });

  test("a map without placement data takes no items", () => {
    expect(
      placingProblem({
        map: createMap(TEAM_OFFICE_MAP_DATA),
        templateKey: "club_house",
        item: furniture("sofa"),
        position: { tx: 24, ty: 17, dir: "down" },
        spaceItems: [],
      }),
    ).toBe("unavailable");
  });
});

test("the footprint is drawn where the camera shows it", () => {
  const footprint = { tx: 10, ty: 5, tw: 2, th: 1 };
  const view = { x: 9 * TILE_PX, y: 4 * TILE_PX, width: 400, height: 300 };
  expect(footprintOnScreen(footprint, view, { width: 800, height: 600 })).toEqual({
    left: 64,
    top: 64,
    width: 128,
    height: 64,
    scale: 2,
  });
});
