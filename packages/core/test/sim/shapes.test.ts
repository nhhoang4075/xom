import { describe, expect, test } from "bun:test";
import type { CollisionShape } from "@xom/protocol/world";
import {
  boxOverlapsShape,
  colliderShapes,
  createMap,
  HITBOX_H,
  HITBOX_W,
  type MapData,
  placeShape,
  placeShapes,
  pointInShape,
  SpaceSim,
  TICK_MS,
} from "#src/sim/index.ts";

/** Foot box (28 x 14) for foot point (x, y): spans x-14..x+14, y-14..y. */
const foot = (x: number, y: number) => ({
  left: x - HITBOX_W / 2,
  right: x + HITBOX_W / 2,
  top: y - HITBOX_H,
  bottom: y,
});

// Data from design/collision.team_office.json
const DOOR_AT = { x: 192, y: 480 }; // item_76
const DOOR_DEFAULT: CollisionShape[] = [{ type: "rect", x: 0, y: 6, w: 64, h: 24 }];
const DOOR_OPEN: CollisionShape[] = [
  { type: "rect", x: 0, y: 6, w: 2, h: 36 },
  { type: "rect", x: 62, y: 6, w: 2, h: 36 },
];
const DOOR_INTERACT: CollisionShape[] = [{ type: "circle", x: 32, y: 30, r: 80 }];
const ITEM_03_POLY: CollisionShape = {
  type: "poly",
  points: [
    [0, 70],
    [28, 70],
    [28, 40],
    [132, 40],
    [132, 70],
    [160, 70],
    [160, 6],
    [0, 6],
  ],
};

describe("foot box constants", () => {
  test("28 x 14", () => {
    expect(HITBOX_W).toBe(28);
    expect(HITBOX_H).toBe(14);
  });
});

describe("placeShape", () => {
  test("flips local y (up) to map y (down)", () => {
    // Local rect y 6..30 at item bottom-left (192, 480): map y 480-30 = 450 .. 474.
    expect(placeShape(DOOR_DEFAULT[0] as CollisionShape, DOOR_AT)).toEqual({
      type: "rect",
      x: 192,
      y: 450,
      w: 64,
      h: 24,
    });
    expect(placeShape({ type: "circle", x: 32, y: 30, r: 80 }, DOOR_AT)).toEqual({
      type: "circle",
      x: 224,
      y: 450,
      r: 80,
    });
    expect(
      placeShape(
        {
          type: "poly",
          points: [
            [0, 70],
            [28, 40],
            [28, 6],
          ],
        },
        DOOR_AT,
      ),
    ).toEqual({
      type: "poly",
      points: [
        [192, 410],
        [220, 440],
        [220, 474],
      ],
    });
  });
  test("colliderShapes falls back to default", () => {
    expect(colliderShapes({ default: DOOR_DEFAULT }, "open")).toBe(DOOR_DEFAULT);
    expect(colliderShapes({ default: DOOR_DEFAULT, open: DOOR_OPEN }, "open")).toBe(DOOR_OPEN);
    expect(colliderShapes({ default: DOOR_DEFAULT, open: DOOR_OPEN }, "default")).toBe(DOOR_DEFAULT);
  });
});

describe("boxOverlapsShape", () => {
  const rect = placeShape({ type: "rect", x: 0, y: 0, w: 64, h: 32 }, { x: 100, y: 200 }); // x 100..164, y 168..200
  test("touching edge is not an overlap, one pixel in is", () => {
    // Box right edge exactly at rect left edge (100).
    expect(boxOverlapsShape(foot(86, 190), rect)).toBe(false);
    expect(boxOverlapsShape(foot(87, 190), rect)).toBe(true);
    // Box bottom exactly on rect top (168).
    expect(boxOverlapsShape(foot(130, 168), rect)).toBe(false);
    expect(boxOverlapsShape(foot(130, 169), rect)).toBe(true);
  });
  test("concave polygon item_03: notch is free, legs block", () => {
    const poly = placeShape(ITEM_03_POLY, { x: 0, y: 200 }); // points in map: y = 200 - local y
    // Notch: local x 28..132, above local y 40 => map y < 160. Box x 60..88, y 120..134 (local y 66..80 is above 70? use inside notch)
    expect(boxOverlapsShape({ left: 60, right: 88, top: 150, bottom: 160 - 0.5 }, poly)).toBe(false);
    // Left leg: local x 0..28, y 6..70 => map x 0..28, y 130..194.
    expect(boxOverlapsShape({ left: 5, right: 20, top: 140, bottom: 154 }, poly)).toBe(true);
    // Body below the notch: local y 6..40 => map y 160..194, x 0..160.
    expect(boxOverlapsShape({ left: 60, right: 88, top: 170, bottom: 184 }, poly)).toBe(true);
    // Box straddling the notch floor.
    expect(boxOverlapsShape({ left: 60, right: 88, top: 150, bottom: 164 }, poly)).toBe(true);
    // Polygon wholly inside the box edge case: box covering the whole poly.
    expect(boxOverlapsShape({ left: -10, right: 200, top: 100, bottom: 220 }, poly)).toBe(true);
    // Box touching the leg side only.
    expect(boxOverlapsShape({ left: 28, right: 56, top: 140, bottom: 154 }, poly)).toBe(false);
  });
  test("circle item_17 interact (16, 22, r 56)", () => {
    const c = placeShape({ type: "circle", x: 16, y: 22, r: 56 }, { x: 100, y: 300 }); // center (116, 278)
    expect(pointInShape(c, 116, 278 + 56)).toBe(true);
    expect(pointInShape(c, 116, 278 + 57)).toBe(false);
    // Box left edge 56 px right of center touches the circle: no overlap.
    expect(boxOverlapsShape({ left: 172, right: 200, top: 270, bottom: 284 }, c)).toBe(false);
    expect(boxOverlapsShape({ left: 171, right: 199, top: 270, bottom: 284 }, c)).toBe(true);
    // Box corner near the circle diagonal stays outside (corner distance > r).
    expect(boxOverlapsShape({ left: 160, right: 188, top: 320, bottom: 334 }, c)).toBe(false);
  });
});

// ---- door ----

const DOOR_KEY = "item_76";
const doorMap = (): MapData => ({
  mapKey: "door-test",
  width: 20,
  height: 20,
  rows: Array.from({ length: 20 }, () => ".".repeat(20)),
  zones: [],
  areas: [],
  spawns: [{ tx: 7, ty: 17 }],
  obstacles: [
    ...placeShapes(DOOR_DEFAULT, DOOR_AT).map((shape) => ({
      shape,
      doorKey: DOOR_KEY,
      when: "closed" as const,
    })),
    ...placeShapes(DOOR_OPEN, DOOR_AT).map((shape) => ({ shape, doorKey: DOOR_KEY, when: "open" as const })),
  ],
  doors: [{ doorKey: DOOR_KEY, triggers: placeShapes(DOOR_INTERACT, DOOR_AT) }],
});

describe("SimMap obstacles and doors", () => {
  test("closed door blocks the doorway, open door leaves the middle free and the strips solid", () => {
    const m = createMap(doorMap());
    // Doorway middle: foot (224, 470) => box y 456..470 inside default rect y 450..474.
    expect(m.overlapsObstacle(foot(224, 470))).toBe(true);
    expect(m.setDoorOpen(DOOR_KEY, true)).toBe(true);
    expect(m.isDoorOpen(DOOR_KEY)).toBe(true);
    expect(m.overlapsObstacle(foot(224, 470))).toBe(false);
    // Left strip: map x 192..194, y 438..474.
    expect(m.overlapsObstacle(foot(200, 470))).toBe(true);
    // Right strip: map x 254..256.
    expect(m.overlapsObstacle(foot(250, 470))).toBe(true);
    expect(m.setDoorOpen(DOOR_KEY, false)).toBe(true);
    expect(m.overlapsObstacle(foot(224, 470))).toBe(true);
    expect(m.setDoorOpen("nope", true)).toBe(false);
  });
  test("an obstacle without a door key always blocks; no obstacles never block", () => {
    const m = createMap({
      ...doorMap(),
      obstacles: [{ shape: placeShape(DOOR_DEFAULT[0] as CollisionShape, DOOR_AT) }],
    });
    expect(m.overlapsObstacle(foot(224, 470))).toBe(true);
    const empty = createMap({ ...doorMap(), obstacles: [], doors: [] });
    expect(empty.overlapsObstacle(foot(224, 470))).toBe(false);
  });
  test("a door without an open list keeps blocking when open (default shapes, always)", () => {
    const m = createMap({
      ...doorMap(),
      obstacles: placeShapes(colliderShapes({ default: DOOR_DEFAULT }, "open"), DOOR_AT).map((shape) => ({
        shape,
      })),
    });
    m.setDoorOpen(DOOR_KEY, true);
    expect(m.overlapsObstacle(foot(224, 470))).toBe(true);
  });
});

describe("SpaceSim with doors", () => {
  const sim = () => {
    let n = 0;
    return new SpaceSim({
      spaceId: "0198b000-0000-7000-8000-000000000900",
      map: doorMap(),
      newId: () => `0198c000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      random: () => 0.5,
    });
  };
  const look = {
    body: "body_a",
    skin: "skin_1",
    eyes: "eyes_1",
    hair: "hair_1",
    top: "top_1",
    bottom: "bottom_1",
    shoes: "shoes_1",
    accessory: null,
  };
  test("walking up opens the door; the middle passes, the strip blocks; stepping away closes it", () => {
    const s = sim();
    const AN = "0198b000-0000-7000-8000-000000000001";
    const MINH = "0198b000-0000-7000-8000-000000000002";
    let now = 1_000_000;
    const join = (userId: string, x: number, y: number) =>
      s.join(
        {
          userId,
          handle: "u",
          displayName: "U",
          look,
          role: "member",
          zoneAccess: [],
          savedPosition: { x, y },
        },
        now,
      );
    // Circle center (224, 450) r 80: foot (224, 559) is 109 away (door closed).
    join(AN, 224, 559);
    join(MINH, 200, 559);
    let seq = 0;
    const hold = (userId: string, dx: number, dy: number, ticks: number) => {
      for (let i = 0; i < ticks; i++) {
        now += TICK_MS;
        s.move(userId, { seq: ++seq, dx, dy }, now);
        s.tick(now);
      }
    };
    expect(createMapDoorOpen(s)).toBe(false);
    // STEP_PX is about 8.5 px per tick: 10 ticks bring AN to y ~ 474, inside the circle.
    hold(AN, 0, -1, 10);
    expect(createMapDoorOpen(s)).toBe(true);
    // 60 ticks in total carry AN through the doorway (box y 450..474) and well north of it.
    hold(AN, 0, -1, 50);
    expect(s.avatarOf(AN)?.y).toBeLessThan(450);
    // Alone far away, the door closes again once nobody is inside the circle.
    hold(AN, 0, 0, 1);
    // The strip blocks MINH walking up at x = 200 (box 186..214 overlaps strip x 192..194).
    hold(MINH, 0, -1, 60);
    expect(s.avatarOf(MINH)?.y).toBeGreaterThanOrEqual(474 + HITBOX_H - 1);
    expect(createMapDoorOpen(s)).toBe(true);
    hold(MINH, 0, 1, 30);
    expect(createMapDoorOpen(s)).toBe(false);
  });
});

function createMapDoorOpen(s: SpaceSim): boolean {
  return (s as unknown as { map: { isDoorOpen(k: string): boolean } }).map.isDoorOpen(DOOR_KEY);
}

describe("SpaceSim door trigger kinds", () => {
  const USER = "0198b000-0000-7000-8000-000000000003";
  const look = {
    body: "body_a",
    skin: "skin_1",
    eyes: "eyes_1",
    hair: "hair_1",
    top: "top_1",
    bottom: "bottom_1",
    shoes: "shoes_1",
    accessory: null,
  };
  // Interact circle center (224, 450) r 80: foot (224, 499) is 49 away (inside), foot (224, 559) is 109 away (outside).
  const run = (trigger: "auto" | "press", y: number) => {
    let n = 0;
    const base = doorMap();
    const s = new SpaceSim({
      spaceId: "0198b000-0000-7000-8000-000000000901",
      map: { ...base, doors: base.doors?.map((d) => ({ ...d, trigger })) },
      newId: () => `0198c000-0000-7000-8000-${String(++n).padStart(12, "0")}`,
      random: () => 0.5,
    });
    const now = 1_000_000;
    s.join(
      {
        userId: USER,
        handle: "u",
        displayName: "U",
        look,
        role: "member",
        zoneAccess: [],
        savedPosition: { x: 224, y },
      },
      now,
    );
    s.tick(now + TICK_MS);
    return createMapDoorOpen(s);
  };
  test("auto: opens with the foot point inside interact, closed outside", () => {
    expect(run("auto", 500)).toBe(true);
    expect(run("auto", 559)).toBe(false);
  });
  test("press: stays closed with the foot point inside interact", () => {
    expect(run("press", 500)).toBe(false);
  });
});
