import { describe, expect, test } from "bun:test";
import { type FurnitureItem, getFurniture } from "#src/catalog/items.ts";
import {
  checkItemPlacement,
  type ItemPlacementGeometry,
  itemFootprint,
  placementColliders,
  templateItemPlacement,
} from "#src/rules/item-placement.ts";
import { createMap, type MapData, TILE_PX } from "#src/sim/map.ts";
import { placeShapes } from "#src/sim/shapes.ts";
import { templateMap } from "#src/sim/template-map.ts";

function furniture(key: string): FurnitureItem {
  const item = getFurniture(key);
  if (!item) throw new Error(`Missing furniture: ${key}`);
  return item;
}

const mapData: MapData = {
  mapKey: "test",
  width: 8,
  height: 5,
  rows: ["########", "#......#", "#......#", "#......#", "########"],
  zones: [
    {
      zoneId: "zone",
      mapKey: "test-zone",
      name: "Test Zone",
      privacy: "open",
      mode: "talk",
      rect: { tx: 1, ty: 1, tw: 4, th: 2 },
    },
  ],
  areas: [{ areaKey: "annex", bounds: { tx: 6, ty: 3, tw: 1, th: 1 }, gates: [], unlocked: false }],
  spawns: [{ tx: 1, ty: 2 }],
};

const geometry: ItemPlacementGeometry = {
  floor: mapData.rows,
  wallFaces: [".######.", "........", "........", "........", "........"],
  items: [{ tx: 2, ty: 2, tw: 1, th: 1 }],
  wallDecor: [{ tx: 3, ty: 0, tw: 1, th: 1 }],
  doors: [{ tx: 6, ty: 1, tw: 1, th: 2 }],
};

const base = {
  map: createMap(mapData),
  geometry,
  item: furniture("radio"),
  position: { tx: 3, ty: 2, dir: "down" as const },
  existingItems: [],
  existingColliders: [],
  colliders: [],
};

describe("checkItemPlacement", () => {
  test("uses the bottom-left anchor for all footprint tiles", () => {
    expect(itemFootprint(furniture("rug"), { tx: 3, ty: 2 })).toEqual({ tx: 3, ty: 1, tw: 2, th: 2 });
  });

  test("rejects a blocking tile, a closed area, and either kind of overlap", () => {
    expect(checkItemPlacement({ ...base, position: { ...base.position, tx: 0 } })).toEqual({
      ok: false,
      reason: "floor",
    });
    expect(checkItemPlacement({ ...base, position: { ...base.position, tx: 6, ty: 3 } })).toEqual({
      ok: false,
      reason: "floor",
    });
    expect(checkItemPlacement({ ...base, position: { ...base.position, tx: 2 } })).toEqual({
      ok: false,
      reason: "overlap",
    });
    expect(
      checkItemPlacement({ ...base, existingItems: [{ tx: 3, ty: 2, tw: 1, th: 1, onWall: false }] }),
    ).toEqual({
      ok: false,
      reason: "overlap",
    });
  });

  test("reserves tiles on both sides of a doorway", () => {
    const geometryWithDoor = { ...geometry, doors: [{ tx: 3, ty: 1, tw: 1, th: 2 }] };
    for (const tx of [2, 3, 4]) {
      expect(
        checkItemPlacement({ ...base, geometry: geometryWithDoor, position: { ...base.position, tx } }),
      ).toEqual({
        ok: false,
        reason: "door",
      });
    }
  });

  test("keeps wall items and floor items out of each other's way", () => {
    const under = { tx: 3, ty: 2, tw: 1, th: 1 };
    const painting = {
      ...base,
      item: furniture("painting"),
      colliders: [],
      geometry: { ...geometry, wallDecor: [], doors: [] },
      position: { ...base.position, ty: 1 },
    };
    const below = { ...under, ty: 1 };
    expect(checkItemPlacement({ ...painting, existingItems: [{ ...below, onWall: false }] }).ok).toBe(true);
    expect(checkItemPlacement({ ...painting, existingItems: [{ ...below, onWall: true }] })).toEqual({
      ok: false,
      reason: "overlap",
    });
    expect(checkItemPlacement({ ...base, existingItems: [{ ...under, onWall: true }] }).ok).toBe(true);
  });

  test("requires a wall face and refuses to overlap wall decorations", () => {
    const item = furniture("whiteboard");
    expect(checkItemPlacement({ ...base, item })).toEqual({ ok: false, reason: "wall" });
    expect(checkItemPlacement({ ...base, item, position: { ...base.position, ty: 1 } })).toEqual({
      ok: false,
      reason: "wall",
    });
  });

  test("assigns the zone only when the whole footprint belongs to it", () => {
    const item = furniture("projector");
    const plainWall = { ...geometry, wallDecor: [], doors: [] };
    expect(
      checkItemPlacement({
        ...base,
        geometry: plainWall,
        item,
        position: { ...base.position, tx: 2, ty: 1 },
      }),
    ).toEqual({
      ok: true,
      zoneId: "zone",
    });
    expect(
      checkItemPlacement({
        ...base,
        geometry: plainWall,
        item,
        position: { ...base.position, tx: 3, ty: 1 },
      }),
    ).toEqual({
      ok: false,
      reason: "zone",
    });
  });

  test("rejects a collider that cuts the last path but permits an open alternate path", () => {
    const map = createMap({ ...mapData, areas: [] });
    const fullWall = { type: "rect", x: 3 * TILE_PX, y: TILE_PX, w: TILE_PX, h: 3 * TILE_PX } as const;
    expect(checkItemPlacement({ ...base, map, colliders: [fullWall] })).toEqual({
      ok: false,
      reason: "path",
    });
    expect(checkItemPlacement({ ...base, map, colliders: [{ ...fullWall, h: TILE_PX }] })).toEqual({
      ok: true,
      zoneId: "zone",
    });
  });
});

test("the generated team office data matches the server map with real placement candidates", () => {
  const map = createMap(templateMap("team_office"));
  const placement = templateItemPlacement("team_office");
  if (!placement) throw new Error("Team office placement geometry is missing.");
  expect(placement.floor).toHaveLength(map.height);
  expect(placement.floor.every((row) => row.length === map.width)).toBe(true);
  for (const key of ["radio", "whiteboard"]) {
    const item = furniture(key);
    const allowsPlacement = placement.floor.some((row, ty) =>
      Array.from(row).some(
        (_, tx) =>
          checkItemPlacement({
            ...base,
            map,
            geometry: placement,
            item,
            position: { tx, ty, dir: "down" },
          }).ok,
      ),
    );
    expect(allowsPlacement).toBe(true);
  }
  expect(placementColliders(furniture("radio"))).toEqual([]);
  expect(placementColliders(furniture("shelf"))).toBeUndefined();
  expect(templateItemPlacement("club_house")).toBeUndefined();
});

test.each([
  "potted_plant",
  "floor_lamp",
  "big_plant",
  "easel",
  "christmas_tree",
  "snack_fridge",
  "piano",
  "gold_statue",
])("%s has one collision shape across its footprint and a place in team_office", (key) => {
  const item = furniture(key);
  const shapes = placementColliders(item);
  expect(shapes).toHaveLength(1);
  for (const shape of shapes ?? []) {
    if (shape.type !== "rect") throw new Error("Expected a rectangle.");
    expect(shape.x).toBeGreaterThanOrEqual(0);
    expect(shape.y).toBeGreaterThanOrEqual(0);
    expect(shape.x + shape.w).toBeLessThanOrEqual(item.footprint.w * TILE_PX);
  }
  const map = createMap(templateMap("team_office"));
  const geometry = templateItemPlacement("team_office");
  if (!geometry) throw new Error("Team office placement geometry is missing.");
  const colliders = placeShapes(shapes ?? [], { x: 30 * TILE_PX, y: 16 * TILE_PX });
  expect(
    checkItemPlacement({
      ...base,
      map,
      geometry,
      item,
      position: { tx: 30, ty: 15, dir: "down" },
      colliders,
    }),
  ).toMatchObject({ ok: true });
});

test("the recorder is placed only in a meeting room", () => {
  const item = furniture("recorder");
  const map = createMap(templateMap("team_office"));
  const geometry = templateItemPlacement("team_office");
  if (!geometry) throw new Error("Team office placement geometry is missing.");
  const at = (tx: number, ty: number) =>
    checkItemPlacement({
      ...base,
      map,
      geometry,
      item,
      position: { tx, ty, dir: "down" },
      colliders: [],
    });
  expect(at(3, 12)).toMatchObject({ ok: true });
  expect(at(30, 15)).toEqual({ ok: false, reason: "zone" });
});

test("an invisible map item does not take its tile", () => {
  const geometry = templateItemPlacement("team_office");
  if (!geometry) throw new Error("Team office placement geometry is missing.");
  const map = createMap(templateMap("team_office"));
  for (const position of [
    { tx: 10, ty: 26, dir: "down" as const },
    { tx: 12, ty: 28, dir: "down" as const },
  ])
    expect(
      checkItemPlacement({
        ...base,
        map,
        geometry,
        item: furniture("balloon_blue"),
        position,
        colliders: [],
      }),
    ).toMatchObject({ ok: true });
});
