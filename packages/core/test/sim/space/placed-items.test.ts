import { describe, expect, test } from "bun:test";
import { canStand, SpaceSim, TEST_MAP_DATA, TILE_PX } from "#src/sim/index.ts";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const T0 = 1_700_000_000_000;

function makeSim() {
  let idN = 0;
  return new SpaceSim({
    spaceId: uid(900),
    map: TEST_MAP_DATA,
    newId: () => `0198c000-0000-7000-8000-${String(++idN).padStart(12, "0")}`,
    random: () => 0.5,
  });
}

const plant = (tx: number, ty: number) => ({
  spaceItemId: uid(50),
  itemKey: "potted_plant",
  zoneId: null,
  tx,
  ty,
  dir: "down" as const,
  level: 1,
  builtin: false,
  stored: false,
  function: null,
  state: null,
  placedBy: uid(1),
});

const centre = (tx: number, ty: number) => ({ x: tx * TILE_PX + TILE_PX / 2, y: ty * TILE_PX + TILE_PX / 2 });

const stands = (sim: SpaceSim, tx: number, ty: number) => {
  const { x, y } = centre(tx, ty);
  return canStand({ map: sim.map, currentZoneId: null, entry: () => ({ allow: true }) }, x, y) === true;
};

describe("placed items", () => {
  test("a placed item blocks its tile", () => {
    const sim = makeSim();
    expect(stands(sim, 4, 4)).toBe(true);
    sim.placeItem(plant(4, 4), T0);
    expect(stands(sim, 4, 4)).toBe(false);
    expect(stands(sim, 6, 4)).toBe(true);
  });

  test("an avatar under a newly placed item is moved to a free tile", () => {
    const sim = makeSim();
    sim.join(
      {
        userId: uid(1),
        handle: "an",
        displayName: "An",
        look: {
          body: { itemKey: "body_01" },
          outfit: { itemKey: "outfit_01", variant: "01" },
          hair: { itemKey: "hair_01", variant: "01" },
        },
        role: "member",
        isVisitor: false,
        showFocusing: true,
        zoneAccess: [],
        savedPosition: null,
      },
      T0,
    );
    const before = sim.avatarOf(uid(1));
    if (!before) throw new Error("avatar did not join");
    const tx = Math.floor(before.x / TILE_PX);
    const ty = Math.floor((before.y - 1) / TILE_PX);

    sim.placeItem(plant(tx, ty), T0 + 1);

    const after = sim.avatarOf(uid(1));
    if (!after) throw new Error("avatar left");
    expect({ x: after.x, y: after.y }).not.toEqual({ x: before.x, y: before.y });
    expect(
      canStand({ map: sim.map, currentZoneId: null, entry: () => ({ allow: true }) }, after.x, after.y),
    ).toBe(true);
  });
});
