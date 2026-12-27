import { describe, expect, test } from "bun:test";
import {
  createMap,
  type MapData,
  pointInShape,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
  TILE_PX,
} from "@xom/core/sim";
import { steer } from "#src/lib/world/input.ts";
import { WorldModel } from "#src/lib/world/model.ts";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const ME = uid(1);
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};
const zone = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "meeting-a");
if (!zone) throw new Error("zone meeting-a missing");
const target = {
  x: (zone.rect.tx + zone.rect.tw / 2) * TILE_PX,
  y: (zone.rect.ty + zone.rect.th / 2) * TILE_PX,
};
const spawn = TEAM_OFFICE_MAP_DATA.spawns[0] as { tx: number; ty: number };
const home = { x: spawn.tx * TILE_PX + TILE_PX / 2, y: spawn.ty * TILE_PX + TILE_PX / 2 };

function setup(map: MapData = TEAM_OFFICE_MAP_DATA) {
  const blocked: string[] = [];
  const sim = new SpaceSim({
    spaceId: uid(900),
    map,
    newId: () => uid(901),
    random: () => 0.5,
  });
  let now = 1_000_000;
  sim.join({ userId: ME, handle: "me", displayName: "Me", look, role: "member", savedPosition: home }, now);
  const client = new WorldModel();
  client.setMap(createMap(map));
  client.apply(sim.snapshot(ME, now), 0);
  const tick = () => {
    const intent = steer({ dx: 0, dy: 0 }, client.autoWalk);
    const next = sim.currentTick + 1;
    sim.move(ME, { tick: next, ...intent }, now);
    client.predictor?.record(next, intent, now);
    now += TICK_MS;
    for (const o of sim.tick(now).out) {
      const mine = o.to.kind === "space" ? o.to.except !== ME : o.to.userIds.includes(ME);
      if (!mine) continue;
      if (o.message.type === "zone:blocked") blocked.push(o.message.zoneId);
      client.apply(o.message, now);
    }
  };
  return { sim, client, tick, blocked };
}

describe("walking to a clicked destination", () => {
  test("crosses the door into a meeting room with the server following the same intents", () => {
    const { sim, client, tick } = setup();
    expect(client.walkTo(target)).toBe(true);
    for (let i = 0; i < 600 && client.autoWalk.walking; i++) tick();
    const server = sim.avatarOf(ME);
    expect(client.autoWalk.walking).toBe(false);
    expect(server?.zoneId).toBe(zone.zoneId);
    expect(Math.hypot((server?.x ?? 0) - target.x, (server?.y ?? 0) - target.y)).toBeLessThan(TILE_PX * 2);
  });

  test("a movement key, zone:blocked and a new snapshot each end the walk", () => {
    const { sim, client } = setup();
    client.walkTo(target);
    expect(steer({ dx: 1, dy: 0 }, client.autoWalk)).toEqual({ dx: 1, dy: 0 });
    expect(client.autoWalk.route()).toEqual([]);

    client.walkTo(target);
    client.apply({ type: "zone:blocked", zoneId: zone.zoneId, reason: "locked", canKnock: true, t: 0 }, 0);
    expect(client.autoWalk.walking).toBe(false);

    client.walkTo(target);
    client.apply(sim.snapshot(ME, 1_000_000), 0);
    expect(client.autoWalk.walking).toBe(false);
  });

  test("an unstuck request cancels local auto-walk", () => {
    const { client } = setup();
    expect(client.walkTo(target)).toBe(true);
    expect(client.autoWalk.walking).toBe(true);
    client.unstuck();
    expect(client.autoWalk.walking).toBe(false);
  });

  test("a click inside a refusing zone pushes into its boundary once and gets zone:blocked", () => {
    const pantry = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "pantry");
    if (!pantry) throw new Error("zone pantry missing");
    const { sim, client, tick, blocked } = setup({
      ...TEAM_OFFICE_MAP_DATA,
      zones: TEAM_OFFICE_MAP_DATA.zones.map((z) => (z === pantry ? { ...z, privacy: "private" } : z)),
    });
    const inside = {
      x: (pantry.rect.tx + pantry.rect.tw / 2) * TILE_PX,
      y: (pantry.rect.ty + pantry.rect.th / 2) * TILE_PX,
    };
    expect(client.walkTo(inside)).toBe(true);
    for (let i = 0; i < 600 && client.autoWalk.walking; i++) tick();
    for (let i = 0; i < 10; i++) tick();
    expect(client.autoWalk.walking).toBe(false);
    expect(blocked).toEqual([pantry.zoneId]);
    const server = sim.avatarOf(ME);
    expect(server?.zoneId).toBeNull();
    expect(Math.abs((server?.y ?? 0) - pantry.rect.ty * TILE_PX)).toBeLessThanOrEqual(2 * TILE_PX);
  });

  test("a click inside a private room with its door outside the zone gets zone:blocked at the door", () => {
    const { sim, client, tick, blocked } = setup({
      ...TEAM_OFFICE_MAP_DATA,
      zones: TEAM_OFFICE_MAP_DATA.zones.map((z) => (z === zone ? { ...z, privacy: "private" } : z)),
    });
    expect(client.walkTo(target)).toBe(true);
    for (let i = 0; i < 600 && client.autoWalk.walking; i++) tick();
    expect(client.autoWalk.walking).toBe(false);
    expect(blocked).toEqual([zone.zoneId]);
    expect(sim.avatarOf(ME)?.zoneId).toBeNull();
  });

  test("nothing happens before the space is known", () => {
    expect(new WorldModel().walkTo(target)).toBe(false);
  });
});

test("a table tennis invitation walks the member into the southern interaction area", () => {
  const { sim, client, tick } = setup();
  expect(client.walkToTableTennisSouth()).toBe(true);
  for (let i = 0; i < 600 && client.autoWalk.walking; i++) tick();
  const me = sim.avatarOf(ME);
  const table = sim.map.interactables.find((item) => item.function === "table_tennis");
  const south = table?.shapes[1];
  if (!me || !south) throw new Error("Missing player or table");
  expect(pointInShape(south, me.x, me.y - 1)).toBe(true);
});

describe("placed items on the way", () => {
  const row = home.y + TILE_PX + 8;
  const from = { x: home.x + 2 * TILE_PX, y: row };
  const to = { x: from.x + 9 * TILE_PX, y: row };
  const sofa = {
    spaceItemId: uid(50),
    itemKey: "sofa",
    function: null,
    tx: Math.floor(from.x / TILE_PX) + 4,
    ty: Math.floor(row / TILE_PX),
    dir: "down" as const,
    zoneId: null,
    stored: false,
    level: 1,
    builtin: false,
    placedBy: ME,
    state: null,
  };
  const placeOnServer = (w: ReturnType<typeof setup>) => {
    for (const o of w.sim.placeItem(sofa, 1_000_000).out) w.client.apply(o.message, 0);
  };
  const gap = (w: ReturnType<typeof setup>) => {
    const server = w.sim.avatarOf(ME);
    const mine = w.client.predictor?.simulated;
    return Math.hypot((server?.x ?? 0) - (mine?.x ?? 0), (server?.y ?? 0) - (mine?.y ?? 0));
  };
  const walk = (w: ReturnType<typeof setup>) => {
    for (let i = 0; i < 600 && w.client.autoWalk.walking; i++) {
      w.tick();
      expect(gap(w)).toBeLessThan(1);
    }
  };

  test("click-to-walk goes round a sofa and the prediction agrees with the server", () => {
    const w = setup();
    w.client.walkTo(from);
    walk(w);
    placeOnServer(w);
    expect(w.client.walkTo(to)).toBe(true);
    expect(w.client.autoWalk.route().some((point) => Math.abs(point.y - row) > 8)).toBe(true);
    walk(w);
    expect(Math.abs((w.sim.avatarOf(ME)?.x ?? 0) - to.x)).toBeLessThan(8);
  });

  test("a sofa placed during a walk changes the route at once", () => {
    const w = setup();
    w.client.walkTo(from);
    walk(w);
    w.client.walkTo(to);
    const before = w.client.autoWalk.route();
    placeOnServer(w);
    expect(w.client.autoWalk.walking).toBe(true);
    expect(w.client.autoWalk.route()).not.toEqual(before);
    walk(w);
    expect(Math.abs((w.sim.avatarOf(ME)?.x ?? 0) - to.x)).toBeLessThan(8);
  });

  test("a reconnect snapshot replaces the placed items, and a map set later still has them", () => {
    const w = setup();
    const snapshot = w.sim.snapshot(ME, 1_000_000);
    const foot = {
      left: sofa.tx * TILE_PX + 8,
      right: sofa.tx * TILE_PX + 30,
      top: sofa.ty * TILE_PX + 10,
      bottom: sofa.ty * TILE_PX + 24,
    };
    w.client.apply({ ...snapshot, spaceItems: [sofa] }, 0);
    expect(w.client.walkMap?.overlapsObstacle(foot)).toBe(true);
    const map = createMap(TEAM_OFFICE_MAP_DATA);
    w.client.setMap(map);
    expect(map.overlapsObstacle(foot)).toBe(true);
    w.client.apply(snapshot, 0);
    expect(map.overlapsObstacle(foot)).toBe(false);
  });
});
