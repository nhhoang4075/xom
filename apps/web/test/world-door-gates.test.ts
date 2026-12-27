import { describe, expect, test } from "bun:test";
import {
  createMap,
  type MapData,
  type Outgoing,
  type SimMap,
  SpaceSim,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
} from "@xom/core/sim";
import { WorldModel } from "#src/lib/world/model.ts";
import { worldViewSource } from "#src/lib/world/world-view-source.ts";

const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [ME, OTHER] = [uid(1), uid(2)];
const T0 = 1_000_000;

const zoneOf = (mapKey: string) => {
  const z = TEAM_OFFICE_MAP_DATA.zones.find((x) => x.mapKey === mapKey);
  if (!z) throw new Error(`zone ${mapKey} missing`);
  return z.zoneId;
};

const withPrivate = (mapKey: string): MapData => ({
  ...TEAM_OFFICE_MAP_DATA,
  zones: TEAM_OFFICE_MAP_DATA.zones.map((z) => (z.mapKey === mapKey ? { ...z, privacy: "private" } : z)),
});

const withDatabaseZoneIds = (data: MapData): MapData => ({
  ...data,
  zones: data.zones.map((z, i) => ({
    ...z,
    zoneId: `0198d000-0000-7000-8000-${String(i + 1).padStart(12, "0")}`,
  })),
});

class Pair {
  readonly sim: SpaceSim;
  readonly client = new WorldModel();
  readonly clientMap: SimMap;
  now = T0;
  worstGapPx = 0;
  blockedMessages = 0;

  constructor(
    data: MapData,
    at: { x: number; y: number },
    role: "member" | "admin",
    zoneAccess: string[] = [],
    clientData: MapData = data,
  ) {
    this.sim = new SpaceSim({ spaceId: uid(900), map: data, newId: () => uid(901), random: () => 0.5 });
    this.clientMap = createMap(clientData);
    this.client.setMap(this.clientMap);
    this.sim.join(
      { userId: ME, handle: "me", displayName: "Me", look, role, zoneAccess, savedPosition: at },
      this.now,
    );
    this.client.apply(this.sim.snapshot(ME, this.now), 0);
  }

  deliver(out: readonly Outgoing[]) {
    for (const o of out) {
      const mine = o.to.kind === "space" ? o.to.except !== ME : o.to.userIds.includes(ME);
      if (!mine) continue;
      if (o.message.type === "zone:blocked") this.blockedMessages++;
      this.client.apply(o.message, this.now);
    }
  }

  run(ticks: number, dx: number, dy: number, strictDoors = true) {
    for (let i = 0; i < ticks; i++) {
      const tick = this.sim.currentTick + 1;
      this.sim.move(ME, { tick, dx, dy }, this.now);
      this.client.predictor?.record(tick, { dx, dy }, this.now);
      this.now += TICK_MS;
      const res = this.sim.tick(this.now);
      const server = this.sim.avatarOf(ME);
      const self = this.client.self;
      if (server && self) {
        const predicted = this.client.positionOf(self, this.now + 10_000);
        this.worstGapPx = Math.max(
          this.worstGapPx,
          Math.hypot(predicted.x - server.x, predicted.y - server.y),
        );
      }
      this.deliver(res.out);
      if (strictDoors) this.assertSameDoors();
    }
  }

  assertSameDoors() {
    const drawn = worldViewSource(this.client);
    for (const d of this.sim.map.doors) {
      expect(this.clientMap.isDoorOpen(d.doorKey)).toBe(this.sim.map.isDoorOpen(d.doorKey));
      expect(drawn.doorOpen(d.doorKey)).toBe(this.sim.map.isDoorOpen(d.doorKey));
    }
  }

  serverX() {
    return this.sim.avatarOf(ME)?.x ?? Number.NaN;
  }
}

describe("client door prediction matches the server", () => {
  test("only rooms in opened areas are available for meetups", () => {
    const data = withDatabaseZoneIds(TEAM_OFFICE_MAP_DATA);
    const p = new Pair(data, { x: 1330, y: 440 }, "member", [], TEAM_OFFICE_MAP_DATA);
    const open = (key: string) =>
      p.client.isZoneAreaOpen(data.zones.find((z) => z.mapKey === key)?.zoneId ?? "");
    expect(open("meeting-a")).toBe(true);
    expect(open("event-hall")).toBe(false);
    expect(open("garden")).toBe(false);
    p.deliver(p.sim.unlockArea("garden", null, p.now).out);
    expect(open("garden")).toBe(true);
    expect(open("event-hall")).toBe(false);
  });

  test("walking to a meetup room starts an auto-walk only when the room is on the map", () => {
    const data = withDatabaseZoneIds(TEAM_OFFICE_MAP_DATA);
    const p = new Pair(data, { x: 1330, y: 440 }, "member", [], TEAM_OFFICE_MAP_DATA);
    p.run(2, 0, 0);
    const zoneId = (key: string) => data.zones.find((z) => z.mapKey === key)?.zoneId ?? "";
    expect(p.client.walkToZone("0198b000-0000-7000-8000-999999999999")).toBe(false);
    expect(p.client.autoWalk.walking).toBe(false);
    expect(p.client.walkToZone(zoneId("pantry"))).toBe(true);
    expect(p.client.autoWalk.walking).toBe(true);
  });

  test("going to the meetup room you are already in succeeds without walking", () => {
    const data = withDatabaseZoneIds(TEAM_OFFICE_MAP_DATA);
    const p = new Pair(data, { x: 1330, y: 440 }, "member", [], TEAM_OFFICE_MAP_DATA);
    p.run(2, 0, 0);
    const zoneId = data.zones.find((z) => z.mapKey === "pantry")?.zoneId ?? "";
    const self = p.client.self;
    if (!self) throw new Error("expected the own avatar");
    self.zoneId = zoneId;
    expect(p.client.walkToZone(zoneId)).toBe(true);
    expect(p.client.autoWalk.walking).toBe(false);
  });

  test("the event hall door stays closed while its area is locked and opens after area:unlocked", () => {
    const p = new Pair(TEAM_OFFICE_MAP_DATA, { x: 1330, y: 440 }, "member");
    p.run(4, 0, 0);
    expect(p.sim.map.isDoorOpen("door:event-hall")).toBe(false);
    expect(p.clientMap.isDoorOpen("door:event-hall")).toBe(false);
    expect(worldViewSource(p.client).doorOpen("door:event-hall")).toBe(false);
    p.deliver(p.sim.unlockArea("event-hall", null, p.now).out);
    p.run(2, 0, 0);
    expect(p.sim.map.isDoorOpen("door:event-hall")).toBe(true);
    expect(p.clientMap.isDoorOpen("door:event-hall")).toBe(true);
    expect(worldViewSource(p.client).doorOpen("door:event-hall")).toBe(true);
  });

  test("a zone-locked room's door stays closed for an outsider on both sides", () => {
    const p = new Pair(TEAM_OFFICE_MAP_DATA, { x: 224, y: 490 }, "member");
    p.sim.join(
      {
        userId: OTHER,
        handle: "o",
        displayName: "O",
        look,
        role: "member",
        savedPosition: { x: 224, y: 200 },
      },
      p.now,
    );
    p.deliver(p.sim.lockZone(OTHER, "client-lock-0001", p.now).out);
    p.run(4, 0, 0);
    expect(p.sim.map.isDoorOpen("door:meeting-a")).toBe(false);
    expect(p.clientMap.isDoorOpen("door:meeting-a")).toBe(false);
    p.deliver(p.sim.unlockZone(OTHER, "client-unlock-0001", p.now).out);
    p.run(2, 0, 0);
    expect(p.sim.map.isDoorOpen("door:meeting-a")).toBe(true);
    expect(p.clientMap.isDoorOpen("door:meeting-a")).toBe(true);
  });

  test("walking into a room shows the shared rhythm that started while the person was outside", () => {
    const p = new Pair(TEAM_OFFICE_MAP_DATA, { x: 224, y: 490 }, "member");
    p.sim.join(
      {
        userId: OTHER,
        handle: "o",
        displayName: "O",
        look,
        role: "member",
        savedPosition: { x: 224, y: 200 },
      },
      p.now,
    );
    const started = p.sim.startRhythm(OTHER, { clientMsgId: "client-rhythm-01", rhythm: "25_5" }, p.now);
    p.deliver(started.out);
    const rhythm = () => p.client.zones.get(zoneOf("meeting-a"))?.zoneRhythm;
    expect(rhythm()).toBeNull();
    p.run(60, 0, -1, false);
    expect(p.client.selfZoneId).toBe(zoneOf("meeting-a"));
    expect(rhythm()?.participantIds).toEqual([OTHER]);
  });

  test("a private room's door follows zone_access, also when it changes while connected", () => {
    const p = new Pair(withPrivate("meeting-a"), { x: 224, y: 490 }, "member");
    expect(p.client.zoneAccess).toEqual([]);
    p.run(5, 0, 0);
    expect(p.sim.map.isDoorOpen("door:meeting-a")).toBe(false);
    expect(p.clientMap.isDoorOpen("door:meeting-a")).toBe(false);
    p.deliver(p.sim.setZoneAccess(ME, [zoneOf("meeting-a")], p.now).out);
    expect(p.client.zoneAccess).toEqual([zoneOf("meeting-a")]);
    p.run(3, 0, 0);
    expect(p.sim.map.isDoorOpen("door:meeting-a")).toBe(true);
    expect(p.clientMap.isDoorOpen("door:meeting-a")).toBe(true);
    p.deliver(p.sim.setZoneAccess(ME, [], p.now).out);
    expect(p.client.zoneAccess).toEqual([]);
    p.run(3, 0, 0);
    expect(p.sim.map.isDoorOpen("door:meeting-a")).toBe(false);
    expect(p.clientMap.isDoorOpen("door:meeting-a")).toBe(false);
    p.deliver(p.sim.setZoneAccess(ME, [zoneOf("meeting-a")], p.now).out);
    p.run(25, 0, -1, false);
    expect(p.sim.avatarOf(ME)?.zoneId).toBe(zoneOf("meeting-a"));
    expect(p.worstGapPx).toBeLessThan(2);
  });

  test("the client does not step into a private zone without access (no rubber band)", () => {
    const p = new Pair(withPrivate("garden"), { x: 1264, y: 624 }, "member");
    p.deliver(p.sim.unlockArea("garden", null, p.now).out);
    p.run(40, 1, 0, false);
    const edge = zoneRect("garden").left;
    expect(p.sim.avatarOf(ME)?.zoneId).toBeNull();
    expect(p.blockedMessages).toBeGreaterThan(0);
    const self = p.client.self;
    if (!self) throw new Error("no self");
    const predicted = p.client.positionOf(self, p.now + 10_000).x;
    expect(predicted).toBeLessThanOrEqual(edge);
    expect(Math.abs(predicted - p.serverX())).toBeLessThan(2);
    expect(p.worstGapPx).toBeLessThan(2);
  });

  test("with access the same walk enters the private zone on both sides", () => {
    const p = new Pair(withPrivate("garden"), { x: 1264, y: 624 }, "member", [zoneOf("garden")]);
    p.deliver(p.sim.unlockArea("garden", null, p.now).out);
    p.run(40, 1, 0);
    expect(p.serverX()).toBeGreaterThan(zoneRect("garden").left);
    expect(p.worstGapPx).toBeLessThan(2);
    expect(p.blockedMessages).toBe(0);
  });
});

describe("the drawn door follows the gates", () => {
  test("onOpen and onClose of the model run once per transition of the drawn door", () => {
    const p = new Pair(TEAM_OFFICE_MAP_DATA, { x: 224, y: 490 }, "member");
    const events: string[] = [];
    p.client.doorHooks = {
      onOpen: (d) => events.push(`open ${d.doorKey}`),
      onClose: (d) => events.push(`close ${d.doorKey}`),
    };
    p.run(5, 0, 0);
    expect(events).toEqual(["open door:meeting-a"]);
    p.run(6, 0, 1);
    expect(events).toEqual(["open door:meeting-a", "close door:meeting-a"]);
  });

  test("a model without a map draws every door closed", () => {
    expect(worldViewSource(new WorldModel()).doorOpen("door:meeting-a")).toBe(false);
  });
});

describe("the predictor and the server agree inside a locked room", () => {
  test("a user standing in a locked room keeps walking inside it when snapshot ids are database ids", () => {
    const serverData = withDatabaseZoneIds(TEAM_OFFICE_MAP_DATA);
    const p = new Pair(serverData, { x: 224, y: 200 }, "member", [], TEAM_OFFICE_MAP_DATA);
    expect(p.sim.avatarOf(ME)?.zoneId).toBe(serverData.zones.find((z) => z.mapKey === "meeting-a")?.zoneId);
    p.deliver(p.sim.lockZone(ME, "client-lock-0001", p.now).out);
    const startX = p.serverX();
    p.run(12, 1, 0, false);
    expect(p.serverX()).toBeGreaterThan(startX + 40);
    const self = p.client.self;
    if (!self) throw new Error("no self");
    expect(Math.abs(p.client.positionOf(self, p.now + 10_000).x - p.serverX())).toBeLessThan(2);
    expect(p.worstGapPx).toBeLessThan(2);
  });
});

function zoneRect(mapKey: string) {
  const z = TEAM_OFFICE_MAP_DATA.zones.find((x) => x.mapKey === mapKey);
  if (!z) throw new Error("zone missing");
  return { left: z.rect.tx * 32 };
}
