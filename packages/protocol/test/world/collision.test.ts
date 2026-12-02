import { describe, expect, test } from "bun:test";
import {
  COLLIDER_STATES,
  ColliderStates,
  CollisionData,
  CollisionShape,
  INTERACT_TRIGGERS,
  InteractTrigger,
  ItemShapes,
  SHAPE_KINDS,
} from "#src/world/collision.ts";

/** Trimmed copy of design/collision.team_office.json. */
const sample = {
  schemaVersion: 1,
  hitbox: { w: 28, h: 14, speed: 160 },
  walls: { wall_5a1ff985h16: { default: [{ type: "rect", x: 18, y: -30, w: 14, h: 64 }] } },
  items: {
    item_17: {
      colliders: { default: [{ type: "rect", x: 2, y: 2, w: 24, h: 16 }] },
      interact: [{ type: "circle", x: 16, y: 22, r: 56 }],
    },
    item_76: {
      sortY: 4,
      colliders: {
        default: [{ type: "rect", x: 0, y: 6, w: 64, h: 24 }],
        open: [
          { type: "rect", x: 0, y: 6, w: 2, h: 36 },
          { type: "rect", x: 62, y: 6, w: 2, h: 36 },
        ],
      },
      interact: [{ type: "circle", x: 32, y: 30, r: 80 }],
    },
    item_03: {
      colliders: {
        default: [
          {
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
          },
        ],
      },
      interact: [],
    },
  },
};

describe("collision shape kinds", () => {
  test("SHAPE_KINDS and COLLIDER_STATES values", () => {
    expect([...SHAPE_KINDS]).toEqual(["rect", "poly", "circle"]);
    expect([...COLLIDER_STATES]).toEqual(["open"]);
  });

  test("rect parses; negative w or NaN fails", () => {
    expect(CollisionShape.safeParse({ type: "rect", x: 2, y: 2, w: 24, h: 16 }).success).toBe(true);
    expect(CollisionShape.safeParse({ type: "rect", x: 0, y: 0, w: -1, h: 16 }).success).toBe(false);
    expect(CollisionShape.safeParse({ type: "rect", x: Number.NaN, y: 0, w: 1, h: 1 }).success).toBe(false);
  });

  test("poly parses with 3 points; 2 points fails", () => {
    const tri = [
      [0, 0],
      [10, 0],
      [0, 10],
    ];
    expect(CollisionShape.safeParse({ type: "poly", points: tri }).success).toBe(true);
    expect(
      CollisionShape.safeParse({
        type: "poly",
        points: [
          [0, 0],
          [10, 0],
        ],
      }).success,
    ).toBe(false);
  });

  test("circle parses; r 0 fails", () => {
    expect(CollisionShape.safeParse({ type: "circle", x: 16, y: 22, r: 56 }).success).toBe(true);
    expect(CollisionShape.safeParse({ type: "circle", x: 16, y: 22, r: 0 }).success).toBe(false);
  });

  test("unknown shape type fails", () => {
    expect(CollisionShape.safeParse({ type: "triangle", x: 0, y: 0 }).success).toBe(false);
  });
});

describe("ColliderStates", () => {
  test("requires default", () => {
    expect(ColliderStates.safeParse({ open: [] }).success).toBe(false);
    expect(ColliderStates.safeParse({ default: [] }).success).toBe(true);
  });

  test("open is optional", () => {
    const parsed = ColliderStates.parse({ default: [{ type: "circle", x: 0, y: 0, r: 1 }] });
    expect(parsed.open).toBeUndefined();
  });
});

describe("CollisionData", () => {
  test("parses the team_office sample", () => {
    const result = CollisionData.safeParse(sample);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.items.item_76?.sortY).toBe(4);
      expect(result.data.items.item_17?.sortY).toBeUndefined();
      expect(result.data.items.item_76?.colliders.open?.length).toBe(2);
    }
  });

  test("rejects a wrong schemaVersion and non-positive hitbox speed", () => {
    expect(CollisionData.safeParse({ ...sample, schemaVersion: 2 }).success).toBe(false);
    expect(CollisionData.safeParse({ ...sample, hitbox: { ...sample.hitbox, speed: 0 } }).success).toBe(
      false,
    );
  });

  test("tolerates unknown extra keys such as a door flag", () => {
    const withDoor = {
      ...sample,
      items: { item_17: { ...sample.items.item_17, door: true } },
    };
    const result = CollisionData.safeParse(withDoor);
    expect(result.success).toBe(true);
    if (result.success) expect("door" in (result.data.items.item_17 ?? {})).toBe(false);
  });
});

describe("interact trigger", () => {
  const item = { colliders: { default: [] }, interact: [] };
  test("INTERACT_TRIGGERS values", () => {
    expect([...INTERACT_TRIGGERS]).toEqual(["auto", "press"]);
  });
  test("a missing trigger defaults to auto", () => {
    expect(ItemShapes.parse(item).trigger).toBe("auto");
  });
  test("press and auto are accepted", () => {
    expect(ItemShapes.parse({ ...item, trigger: "press" }).trigger).toBe("press");
    expect(InteractTrigger.safeParse("auto").success).toBe(true);
  });
  test("another value is rejected", () => {
    expect(ItemShapes.safeParse({ ...item, trigger: "hover" }).success).toBe(false);
  });
});
