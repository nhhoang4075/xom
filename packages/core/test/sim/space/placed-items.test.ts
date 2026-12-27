import { describe, expect, test } from "bun:test";
import type { SpaceItem } from "@xom/protocol";
import { purchasedItemShapes } from "#src/rules/item-placement.ts";
import {
  boxOverlapsShape,
  footBox,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
  TILE_PX,
} from "#src/sim/index.ts";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ME = uid(1);
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};
const AT = { tx: 24, ty: 17 };

const item = (itemKey: string, over: Partial<SpaceItem> = {}): SpaceItem => ({
  spaceItemId: uid(50),
  itemKey,
  function: null,
  ...AT,
  dir: "down",
  zoneId: null,
  stored: false,
  level: 1,
  builtin: false,
  placedBy: ME,
  state: null,
  ...over,
});

function setup(at: { x: number; y: number }) {
  const sim = new SpaceSim({
    spaceId: uid(900),
    map: TEAM_OFFICE_MAP_DATA,
    newId: () => uid(901),
    random: () => 0.5,
  });
  let now = 1_000_000;
  sim.join({ userId: ME, handle: "me", displayName: "Me", look, role: "member", savedPosition: at }, now);
  const pos = () => {
    const avatar = sim.avatarOf(ME);
    if (!avatar) throw new Error("no avatar");
    return avatar;
  };
  const hold = (dx: number, dy: number, ticks: number) => {
    for (let i = 0; i < ticks; i++) {
      sim.move(ME, { tick: sim.currentTick + 1, dx, dy }, now);
      now += TICK_MS;
      sim.tick(now);
    }
  };
  return { sim, pos, hold, place: (placed: SpaceItem) => sim.placeItem(placed, now) };
}

const westOfItem = { x: 21.5 * TILE_PX, y: (AT.ty + 1) * TILE_PX - 8 };

describe("placed items in SpaceSim", () => {
  test.each(["sofa", "bench", "potted_plant", "floor_lamp", "big_plant"])(
    "%s stops an avatar walking into it",
    (itemKey) => {
      const { pos, hold, place } = setup(westOfItem);
      place(item(itemKey));
      hold(1, 0, 40);
      expect(pos().x).toBeGreaterThan(westOfItem.x);
      expect(pos().x).toBeLessThan(AT.tx * TILE_PX);
    },
  );

  test("a sofa blocks its shape: 2 px inside the footprint, from 4 px above its bottom", () => {
    expect(purchasedItemShapes(item("sofa"))).toEqual([
      { type: "rect", x: AT.tx * TILE_PX + 2, y: AT.ty * TILE_PX + 8, w: 60, h: 20 },
    ]);
  });

  test.each([
    ["a rug", item("rug")],
    ["the mascot cat", item("mascot_cat")],
    ["a radio, whose template collider is empty", item("radio")],
    ["a wall item", item("painting")],
    ["a stored item", item("sofa", { stored: true, tx: null, ty: null })],
  ])("%s does not block", (_name, placed) => {
    const { pos, hold, place } = setup(westOfItem);
    place(placed);
    hold(1, 0, 40);
    expect(pos().x).toBeGreaterThan((AT.tx + 2) * TILE_PX);
  });

  test("an avatar standing where an item lands is moved beside it and can walk on", () => {
    const { pos, hold, place } = setup({ x: (AT.tx + 1) * TILE_PX, y: (AT.ty + 1) * TILE_PX - 6 });
    const sofa = item("sofa");
    const { out } = place(sofa);
    expect(out[0]?.message.type).toBe("item:placed");
    const [shape] = purchasedItemShapes(sofa);
    if (!shape) throw new Error("no shape");
    const moved = pos();
    expect(boxOverlapsShape(footBox(moved), shape)).toBe(false);
    expect(Math.hypot(moved.x - (AT.tx + 1) * TILE_PX, moved.y - (AT.ty + 1) * TILE_PX)).toBeLessThan(
      3 * TILE_PX,
    );
    hold(0, moved.y > AT.ty * TILE_PX ? 1 : -1, 3);
    expect(pos().y).not.toBe(moved.y);
  });

  test("an avatar in a room stays in that room when an item lands on it", () => {
    const zone = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "meeting-a");
    if (!zone) throw new Error("zone meeting-a missing");
    const { pos, place } = setup({
      x: (zone.rect.tx + 1.5) * TILE_PX,
      y: (zone.rect.ty + zone.rect.th - 1) * TILE_PX - 8,
    });
    const start = pos();
    expect(start.zoneId).toBe(zone.zoneId);
    const { out } = place(
      item("potted_plant", { tx: Math.floor(start.x / TILE_PX), ty: Math.floor((start.y - 1) / TILE_PX) }),
    );
    expect([pos().x, pos().y]).not.toEqual([start.x, start.y]);
    expect(pos().zoneId).toBe(zone.zoneId);
    expect(out.some((o) => o.message.type === "zone:left")).toBe(false);
  });
});
