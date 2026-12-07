import { describe, expect, test } from "bun:test";
import { AutoWalk, createMap, type PathContext, STALL_TICKS, TEST_MAP_DATA, TILE_PX } from "@xom/core/sim";

const map = createMap(TEST_MAP_DATA);
const context = (): PathContext => ({
  map,
  currentZoneId: null,
  entry: () => ({ allow: true }),
  widthPx: map.widthPx,
  heightPx: map.heightPx,
});
const spawn = TEST_MAP_DATA.spawns[0] as { tx: number; ty: number };
const home = { x: spawn.tx * TILE_PX + TILE_PX / 2, y: spawn.ty * TILE_PX + TILE_PX / 2 };
const near = { x: home.x + 2 * TILE_PX, y: home.y };

describe("AutoWalk", () => {
  test("an avatar that never moves is re-planned once, then the walk is dropped", () => {
    let plans = 0;
    const walk = new AutoWalk({
      position: () => home,
      context: () => {
        plans++;
        return context();
      },
    });
    expect(walk.walkTo(near)).toBe(true);
    let ticks = 0;
    while (walk.walking && ticks < 100) {
      walk.next();
      ticks++;
    }
    expect(plans).toBe(2);
    expect(ticks).toBeLessThanOrEqual(2 * STALL_TICKS + 2);
    expect(walk.route()).toEqual([]);
  });

  test("cancel clears the path and a new target replaces the old one", () => {
    const walk = new AutoWalk({ position: () => home, context });
    walk.walkTo(near);
    walk.walkTo({ x: home.x, y: home.y + TILE_PX });
    expect(walk.route().at(-1)).toEqual({ x: home.x, y: home.y + TILE_PX });
    walk.cancel();
    expect(walk.next()).toEqual({ dx: 0, dy: 0 });
    expect(walk.route()).toEqual([]);
  });
});
