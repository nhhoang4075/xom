import { describe, expect, test } from "bun:test";
import {
  AutoWalk,
  builtInDoorGates,
  createMap,
  type DoorZoneSubject,
  findPath,
  type MapData,
  type PathContext,
  pathContext,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
  TILE_PX,
} from "@xom/core/sim";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ME = uid(1);
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};
const open: MapData = {
  ...TEAM_OFFICE_MAP_DATA,
  areas: TEAM_OFFICE_MAP_DATA.areas.map((a) => ({ ...a, unlocked: true })),
};
const spawn = open.spawns[0] as { tx: number; ty: number };
const home = { x: spawn.tx * TILE_PX + TILE_PX / 2, y: spawn.ty * TILE_PX + TILE_PX / 2 };

function walker(data: MapData = open) {
  const sim = new SpaceSim({ spaceId: uid(900), map: data, newId: () => uid(901), random: () => 0.5 });
  let now = 1_000_000;
  sim.join({ userId: ME, handle: "me", displayName: "Me", look, role: "member", savedPosition: home }, now);
  const map = createMap(data);
  const avatar = () => {
    const a = sim.avatarOf(ME);
    if (!a) throw new Error("avatar missing");
    return a;
  };
  const context = () => {
    const a = avatar();
    const entry = () => ({ allow: true }) as const;
    return pathContext<DoorZoneSubject>({
      map,
      gates: builtInDoorGates(map, entry),
      subject: { x: a.x, y: a.y, zoneId: a.zoneId },
      entry,
      now,
    });
  };
  const walk = new AutoWalk({ position: avatar, context });
  const run = () => {
    let ticks = 0;
    for (; ticks < 2000; ticks++) {
      const intent = walk.next();
      if (!walk.walking) break;
      sim.move(ME, { tick: sim.currentTick + 1, ...intent }, now);
      now += TICK_MS;
      sim.tick(now);
    }
    return ticks;
  };
  return { sim, map, walk, run, avatar, context };
}

const centre = (rect: { tx: number; ty: number; tw: number; th: number }) => ({
  x: (rect.tx + rect.tw / 2) * TILE_PX,
  y: (rect.ty + rect.th / 2) * TILE_PX,
});

describe("paths on team_office walked by the real movement step", () => {
  for (const zone of open.zones) {
    test(`from the spawn to ${zone.mapKey} and back`, () => {
      const w = walker();
      const target = centre(zone.rect);
      expect(w.walk.walkTo(target)).toBe(true);
      const end = w.walk.route().at(-1) as { x: number; y: number };
      w.run();
      expect(Math.hypot(w.avatar().x - end.x, w.avatar().y - end.y)).toBeLessThan(TILE_PX / 2);
      expect(w.avatar().zoneId).toBe(zone.zoneId);

      expect(w.walk.walkTo(home)).toBe(true);
      w.run();
      expect(Math.hypot(w.avatar().x - home.x, w.avatar().y - home.y)).toBeLessThan(TILE_PX / 2);
    });
  }

  test("tile centres sampled across the whole map are walked to", () => {
    const failures: string[] = [];
    const w = walker();
    for (let ty = 2; ty < open.height; ty += 3)
      for (let tx = 1; tx < open.width; tx += 3) {
        const target = { x: tx * TILE_PX + TILE_PX / 2, y: ty * TILE_PX + TILE_PX / 2 };
        if (!w.walk.walkTo(target)) continue;
        const end = w.walk.route().at(-1) as { x: number; y: number };
        w.run();
        const off = Math.hypot(w.avatar().x - end.x, w.avatar().y - end.y);
        if (off >= TILE_PX / 2) failures.push(`${tx},${ty} off by ${off.toFixed(1)}`);
      }
    expect(failures).toEqual([]);
  }, 60_000);

  test("kept stand cells and reused buffers give the same paths as a search that keeps nothing", () => {
    const w = walker();
    const targets = open.zones.map((z) => centre(z.rect));
    for (let ty = 2; ty < open.height; ty += 3)
      for (let tx = 1; tx < open.width; tx += 3)
        targets.push({ x: tx * TILE_PX + TILE_PX / 2, y: ty * TILE_PX + TILE_PX / 2 });
    const cold = targets.map((target) => findPath({ ...w.context() }, home, target));
    const kept = targets.map((target) => findPath(w.context(), home, target));
    const again = targets.map((target) => findPath(w.context(), home, target));
    expect(kept).toEqual(cold);
    expect(again).toEqual(cold);
  }, 60_000);

  test("finding a path stays within 100 ms, blocked and unreachable targets included", () => {
    const w = walker();
    const targets = [
      ...open.zones.map((z) => centre(z.rect)),
      { x: 0, y: 0 },
      { x: w.map.widthPx, y: w.map.heightPx },
      { x: w.map.widthPx, y: 0 },
      { x: 0, y: w.map.heightPx },
    ];
    const worstOf = (context: () => PathContext) => {
      let worst = 0;
      for (const target of targets) {
        let best = Number.POSITIVE_INFINITY;
        for (let run = 0; run < 5; run++) {
          const started = performance.now();
          findPath(context(), home, target);
          best = Math.min(best, performance.now() - started);
        }
        worst = Math.max(worst, best);
      }
      return worst;
    };
    const cold = worstOf(() => ({ ...w.context() }));
    const kept = worstOf(w.context);
    console.info(`worst team_office path: ${cold.toFixed(1)} ms cold, ${kept.toFixed(1)} ms kept`);
    expect(cold).toBeLessThanOrEqual(100);
    expect(kept).toBeLessThanOrEqual(100);
  });
});

describe("what blocks a path", () => {
  test("a locked area is not entered; the walk ends at the nearest reachable spot outside", () => {
    const w = walker(TEAM_OFFICE_MAP_DATA);
    const area = TEAM_OFFICE_MAP_DATA.areas[0];
    if (!area) throw new Error("area missing");
    expect(w.walk.walkTo(centre(area.bounds))).toBe(true);
    w.run();
    const tx = Math.floor(w.avatar().x / TILE_PX);
    const ty = Math.floor((w.avatar().y - 1) / TILE_PX);
    expect(w.map.isBlockedTile(tx, ty)).toBe(false);
  });

  test("a target that cannot be approached gives no path", () => {
    const w = walker();
    expect(findPath(w.context(), home, home)).toEqual([home]);
    const sealed = { ...w.context(), map: { ...w.context().map, overlapsObstacle: () => true } };
    expect(findPath(sealed, home, { x: home.x + 200, y: home.y })).toBeNull();
  });
});
