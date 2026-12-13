import { describe, expect, test } from "bun:test";
import { createMap, SpaceSim, TEAM_OFFICE_MAP_DATA, TICK_MS, TILE_PX } from "@xom/core/sim";
import { steer } from "#src/lib/world/input.ts";
import {
  type MapPreviewBox,
  mapPreviewBox,
  minimapToWorld,
  type ScreenRect,
} from "#src/lib/world/minimap-point.ts";
import { WorldModel } from "#src/lib/world/model.ts";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ME = uid(1);
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};
const box = mapPreviewBox(TEAM_OFFICE_MAP_DATA);
const spawn = TEAM_OFFICE_MAP_DATA.spawns[0] as { tx: number; ty: number };
const home = { x: spawn.tx * TILE_PX + TILE_PX / 2, y: spawn.ty * TILE_PX + TILE_PX / 2 };
const zone = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "meeting-a");
if (!zone) throw new Error("zone meeting-a missing");
const target = {
  x: (zone.rect.tx + zone.rect.tw / 2) * TILE_PX,
  y: (zone.rect.ty + zone.rect.th / 2) * TILE_PX,
};

const toScreen = (point: { x: number; y: number }, rect: ScreenRect, b: MapPreviewBox) => {
  const scale = Math.min(rect.width / b.width, rect.height / b.height);
  return {
    x: rect.left + (rect.width - b.width * scale) / 2 + (point.x - b.x) * scale,
    y: rect.top + (rect.height - b.height * scale) / 2 + (point.y - b.y) * scale,
  };
};

const wallNearFloor = () => {
  const rows = TEAM_OFFICE_MAP_DATA.rows;
  for (let ty = 1; ty < rows.length - 1; ty++) {
    const row = rows[ty] ?? "";
    for (let tx = 1; tx < row.length - 1; tx++) {
      if (row[tx] === "#" && row[tx - 1] !== "#" && row[tx - 1] !== undefined) {
        return { x: tx * TILE_PX + TILE_PX / 2, y: ty * TILE_PX + TILE_PX / 2 };
      }
    }
  }
  throw new Error("no wall tile beside the floor");
};

function setup() {
  const sim = new SpaceSim({
    spaceId: uid(900),
    map: TEAM_OFFICE_MAP_DATA,
    newId: () => uid(901),
    random: () => 0.5,
  });
  let now = 1_000_000;
  sim.join({ userId: ME, handle: "me", displayName: "Me", look, role: "member", savedPosition: home }, now);
  const client = new WorldModel();
  client.setMap(createMap(TEAM_OFFICE_MAP_DATA));
  client.apply(sim.snapshot(ME, now), 0);
  const tick = () => {
    const intent = steer({ dx: 0, dy: 0 }, client.autoWalk);
    const next = sim.currentTick + 1;
    sim.move(ME, { tick: next, ...intent }, now);
    client.predictor?.record(next, intent, now);
    now += TICK_MS;
    for (const o of sim.tick(now).out) {
      const mine = o.to.kind === "space" ? o.to.except !== ME : o.to.userIds.includes(ME);
      if (mine) client.apply(o.message, now);
    }
  };
  return { sim, client, tick };
}

describe("Minimap coordinate conversion", () => {
  const sizes: ScreenRect[] = [
    { left: 1200, top: 640, width: 232, height: 96 },
    { left: 0, top: 0, width: 96, height: 232 },
    { left: 37.5, top: 12.25, width: 500, height: 500 },
  ];

  test("maps a screen point back to the same world point at every size", () => {
    for (const rect of sizes) {
      const screen = toScreen(target, rect, box);
      const world = minimapToWorld(screen, rect, box);
      expect(world?.x).toBeCloseTo(target.x, 6);
      expect(world?.y).toBeCloseTo(target.y, 6);
    }
  });

  test("corners of the drawn map land on the map bounds", () => {
    for (const rect of sizes) {
      const topLeft = minimapToWorld(toScreen({ x: box.x, y: box.y }, rect, box), rect, box);
      const bottomRight = minimapToWorld(
        toScreen({ x: box.x + box.width, y: box.y + box.height }, rect, box),
        rect,
        box,
      );
      expect(topLeft?.x).toBeCloseTo(box.x, 6);
      expect(topLeft?.y).toBeCloseTo(box.y, 6);
      expect(bottomRight?.x).toBeCloseTo(box.x + box.width, 6);
      expect(bottomRight?.y).toBeCloseTo(box.y + box.height, 6);
    }
  });

  test("a press in the letterbox around the map or on an empty element picks nothing", () => {
    const wide = { left: 0, top: 0, width: 1000, height: 100 };
    expect(minimapToWorld({ x: 1, y: 50 }, wide, box)).toBeNull();
    const tall = { left: 0, top: 0, width: 100, height: 1000 };
    expect(minimapToWorld({ x: 50, y: 1 }, tall, box)).toBeNull();
    expect(minimapToWorld({ x: 0, y: 0 }, { left: 0, top: 0, width: 0, height: 0 }, box)).toBeNull();
  });
});

describe("walking to a Minimap destination", () => {
  const rect = { left: 1200, top: 640, width: 232, height: 96 };

  test("a reachable point is walked to with the server following the same intents", () => {
    const { sim, client, tick } = setup();
    const point = minimapToWorld(toScreen(target, rect, box), rect, box);
    if (!point) throw new Error("no point");
    expect(client.walkTo(point)).toBe(true);
    for (let i = 0; i < 600 && client.autoWalk.walking; i++) tick();
    const server = sim.avatarOf(ME);
    expect(client.autoWalk.walking).toBe(false);
    expect(server?.zoneId).toBe(zone.zoneId);
    expect(Math.hypot((server?.x ?? 0) - target.x, (server?.y ?? 0) - target.y)).toBeLessThan(TILE_PX * 2);
  });

  test("an unreachable point ends at the nearest reachable point", () => {
    const { sim, client, tick } = setup();
    const wall = wallNearFloor();
    const point = minimapToWorld(toScreen(wall, rect, box), rect, box);
    if (!point) throw new Error("no point");
    expect(client.walkTo(point)).toBe(true);
    const planned = client.autoWalk.route().at(-1);
    if (!planned) throw new Error("no route");
    const start = Math.hypot(home.x - wall.x, home.y - wall.y);
    for (let i = 0; i < 2000 && client.autoWalk.walking; i++) tick();
    const server = sim.avatarOf(ME);
    const x = server?.x ?? 0;
    const y = server?.y ?? 0;
    expect(client.autoWalk.walking).toBe(false);
    expect(TEAM_OFFICE_MAP_DATA.rows[Math.floor(y / TILE_PX)]?.[Math.floor(x / TILE_PX)]).not.toBe("#");
    expect(Math.hypot(x - planned.x, y - planned.y)).toBeLessThan(TILE_PX);
    expect(Math.hypot(x - wall.x, y - wall.y)).toBeLessThan(Math.min(start, TILE_PX * 3));
  });

  test("a movement key replaces the Minimap walk", () => {
    const { client, tick } = setup();
    const point = minimapToWorld(toScreen(target, rect, box), rect, box);
    if (!point) throw new Error("no point");
    client.walkTo(point);
    tick();
    expect(client.autoWalk.walking).toBe(true);
    expect(steer({ dx: -1, dy: 0 }, client.autoWalk)).toEqual({ dx: -1, dy: 0 });
    expect(client.autoWalk.walking).toBe(false);
  });
});
