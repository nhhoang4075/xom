import { describe, expect, test } from "bun:test";
import { createMap, SpaceSim, TEAM_OFFICE_MAP_DATA, TICK_MS, TILE_PX } from "@xom/core/sim";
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

  test("nothing happens before the space is known", () => {
    expect(new WorldModel().walkTo(target)).toBe(false);
  });
});
