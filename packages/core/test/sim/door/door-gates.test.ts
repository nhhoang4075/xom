import { describe, expect, test } from "bun:test";
import {
  createMap,
  type DoorAvatar,
  type DoorGate,
  type DoorHooks,
  type MapData,
  SpaceSim,
  syncDoors,
  TEAM_OFFICE_MAP_DATA,
  TICK_MS,
} from "#src/sim/index.ts";

const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [AN, MINH, LAN] = [uid(1), uid(2), uid(3)];
const T0 = 1_000_000;

const OUTSIDE_MEETING_A = { x: 224, y: 450 };
const INSIDE_MEETING_A = { x: 224, y: 440 };
const DEEP_INSIDE_MEETING_A = { x: 224, y: 200 };
const DOORWAY_MEETING_A = { x: 224, y: 462 };
const NEAR_EVENT_HALL_DOOR = { x: 1330, y: 440 };

const meetingAZone = TEAM_OFFICE_MAP_DATA.zones.find((z) => z.mapKey === "meeting-a");
if (!meetingAZone) throw new Error("meeting-a zone missing");

const privateMeetingA: MapData = {
  ...TEAM_OFFICE_MAP_DATA,
  zones: TEAM_OFFICE_MAP_DATA.zones.map((z) => (z.mapKey === "meeting-a" ? { ...z, privacy: "private" } : z)),
};

type Role = "owner" | "admin" | "member" | "guest";

class Harness {
  readonly sim: SpaceSim;
  now = T0;
  private idN = 0;

  constructor(
    map: MapData = TEAM_OFFICE_MAP_DATA,
    extra: { gates?: DoorGate<DoorAvatar>[]; hooks?: DoorHooks } = {},
  ) {
    this.sim = new SpaceSim({
      spaceId: uid(900),
      map,
      newId: () => `0198c000-0000-7000-8000-${String(++this.idN).padStart(12, "0")}`,
      random: () => 0.5,
      ...(extra.hooks ? { doorHooks: extra.hooks } : {}),
      ...(extra.gates ? { doorGates: extra.gates } : {}),
    });
  }

  join(userId: string, at: { x: number; y: number }, role: Role = "member", zoneAccess: string[] = []) {
    this.sim.join(
      { userId, handle: `u${userId.slice(-2)}`, displayName: "U", look, role, zoneAccess, savedPosition: at },
      this.now,
    );
  }

  ticks(n = 1) {
    for (let i = 0; i < n; i++) {
      this.now += TICK_MS;
      this.sim.tick(this.now);
    }
  }

  hold(userId: string, dx: number, dy: number, ticks: number) {
    for (let i = 0; i < ticks; i++) {
      this.sim.move(userId, { tick: this.sim.currentTick + 1, dx, dy }, this.now);
      this.ticks(1);
    }
  }

  doorOpen(doorKey: string) {
    return this.sim.map.isDoorOpen(doorKey);
  }
}

describe("door bindings in the map data", () => {
  const expected: Record<string, { areaKey: string | null; zoneKey: string | null }> = {
    "door:entrance": { areaKey: null, zoneKey: null },
    "door:meeting-a": { areaKey: null, zoneKey: "meeting-a" },
    "door:meeting-b": { areaKey: null, zoneKey: "meeting-b" },
    "door:event-hall": { areaKey: "event-hall", zoneKey: "event-hall" },
    "door:pantry": { areaKey: null, zoneKey: "pantry" },
    "door:focus": { areaKey: null, zoneKey: "focus" },
  };

  test("every team_office door carries the area and zone derived from the export geometry", () => {
    const doors = TEAM_OFFICE_MAP_DATA.doors ?? [];
    expect(doors.map((d) => d.doorKey).sort()).toEqual(Object.keys(expected).sort());
    for (const door of doors)
      expect(JSON.stringify([door.doorKey, door.areaKey, door.zoneKey])).toBe(
        JSON.stringify([door.doorKey, expected[door.doorKey]?.areaKey, expected[door.doorKey]?.zoneKey]),
      );
  });

  test("every bound area and zone exists in the map", () => {
    for (const door of TEAM_OFFICE_MAP_DATA.doors ?? []) {
      if (door.areaKey !== null)
        expect(TEAM_OFFICE_MAP_DATA.areas.some((a) => a.areaKey === door.areaKey)).toBe(true);
      if (door.zoneKey !== null)
        expect(TEAM_OFFICE_MAP_DATA.zones.some((z) => z.mapKey === door.zoneKey)).toBe(true);
    }
  });
});

describe("area gate", () => {
  test("the event hall door stays closed while its area is locked and opens after unlockArea", () => {
    const h = new Harness();
    h.join(AN, NEAR_EVENT_HALL_DOOR);
    h.ticks(3);
    expect(h.doorOpen("door:event-hall")).toBe(false);
    h.sim.unlockArea("event-hall", null, h.now);
    h.ticks(1);
    expect(h.doorOpen("door:event-hall")).toBe(true);
  });

  test("a door of an unlocked area-less room is not affected by locked areas", () => {
    const h = new Harness();
    h.join(AN, OUTSIDE_MEETING_A);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
  });
});

describe("zone lock gate", () => {
  test("a locked room keeps its door closed for an outsider and opens again after the unlock", () => {
    const h = new Harness();
    h.join(AN, DEEP_INSIDE_MEETING_A);
    h.join(MINH, OUTSIDE_MEETING_A);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
    h.sim.lockZone(AN, "client-lock-0001", h.now);
    h.ticks(2);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
    h.sim.unlockZone(AN, "client-unlock-0001", h.now);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
  });

  test("the door stays closed when the occupant and the outsider are both denied", () => {
    const h = new Harness();
    h.join(AN, INSIDE_MEETING_A);
    h.join(MINH, OUTSIDE_MEETING_A);
    h.join(LAN, DEEP_INSIDE_MEETING_A);
    h.sim.lockZone(AN, "client-lock-0002", h.now);
    h.ticks(2);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
  });

  test("owners and admins are blocked at a locked room door", () => {
    for (const role of ["owner", "admin"] as const) {
      const h = new Harness();
      h.join(AN, DEEP_INSIDE_MEETING_A);
      h.join(MINH, OUTSIDE_MEETING_A, role);
      h.sim.lockZone(AN, `client-lock-${role}`, h.now);
      h.ticks(1);
      expect(h.doorOpen("door:meeting-a")).toBe(false);
      h.hold(MINH, 0, -1, 8);
      expect(h.sim.avatarOf(MINH)?.zoneId).toBeNull();
      expect(h.sim.avatarOf(MINH)?.y).toBeGreaterThanOrEqual(448);
    }
  });

  test("outside Owner/Admin unlock opens the door by the normal rules", () => {
    for (const role of ["owner", "admin"] as const) {
      const h = new Harness();
      h.join(AN, DEEP_INSIDE_MEETING_A);
      h.join(MINH, OUTSIDE_MEETING_A, role);
      h.sim.lockZone(AN, `client-lock-outside-${role}`, h.now);
      h.ticks(1);
      expect(h.doorOpen("door:meeting-a")).toBe(false);
      const unlock = h.sim.handle(
        MINH,
        {
          type: "zone:unlock",
          clientMsgId: `client-unlock-outside-${role}`,
          zoneId: meetingAZone.zoneId,
        },
        h.now,
      );
      expect(unlock.out.some((out) => out.message.type === "zone:unlocked")).toBe(true);
      h.ticks(1);
      expect(h.doorOpen("door:meeting-a")).toBe(true);
      h.hold(MINH, 0, -1, 8);
      expect(h.sim.avatarOf(MINH)?.zoneId).toBe(meetingAZone.zoneId);
    }
  });

  test("an accepted knock still opens the door for its pass", () => {
    const h = new Harness();
    h.join(AN, DEEP_INSIDE_MEETING_A);
    h.join(MINH, OUTSIDE_MEETING_A);
    h.sim.lockZone(AN, "client-lock-knock", h.now);
    h.sim.knock(MINH, { clientMsgId: "client-knock-0001", zoneId: meetingAZone.zoneId }, h.now);
    h.sim.answerKnock(AN, { clientMsgId: "client-answer-0001", userId: MINH, accept: true }, h.now);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
  });

  test("the last person unlocks from inside before walking out", () => {
    const h = new Harness();
    h.join(AN, INSIDE_MEETING_A);
    h.sim.lockZone(AN, "client-lock-last-person", h.now);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
    h.hold(AN, 0, 1, 6);
    expect(h.sim.avatarOf(AN)?.zoneId).toBe(meetingAZone.zoneId);
    const unlock = h.sim.handle(AN, { type: "zone:unlock", clientMsgId: "client-unlock-last-person" }, h.now);
    expect(unlock.out.some((out) => out.message.type === "zone:unlocked")).toBe(true);
    h.hold(AN, 0, 1, 14);
    expect(h.sim.avatarOf(AN)?.zoneId).toBeNull();
    expect(h.sim.avatarOf(AN)?.y).toBeGreaterThan(448);
  });

  test("team_office door transition keeps a doorway avatar mobile and blocks the waiting member", () => {
    const doorwayUser = uid(4);
    const h = new Harness();
    h.join(AN, DEEP_INSIDE_MEETING_A);
    h.join(MINH, OUTSIDE_MEETING_A);
    h.join(LAN, { x: 320, y: 450 }, "admin");
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
    h.sim.lockZone(AN, "client-lock-doorway", h.now);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
    h.hold(LAN, -1, 0, 8);
    h.hold(MINH, 0, -1, 4);
    expect(h.sim.avatarOf(MINH)?.zoneId).toBeNull();
    expect(h.sim.avatarOf(MINH)?.y).toBeGreaterThanOrEqual(448);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
    h.hold(LAN, 1, 0, 12);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
    h.sim.handle(AN, { type: "zone:unlock", clientMsgId: "client-unlock-doorway" }, h.now);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
    h.hold(MINH, 0, 1, 8);
    h.join(doorwayUser, DOORWAY_MEETING_A);
    h.ticks(1);
    h.sim.lockZone(AN, "client-relock-doorway", h.now);
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
    h.hold(doorwayUser, 0, 1, 6);
    expect(h.sim.avatarOf(doorwayUser)?.y).toBeGreaterThan(510);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
  });
});

describe("zone access gate", () => {
  test("a private room's door stays closed without access and opens with it", () => {
    const denied = new Harness(privateMeetingA);
    denied.join(AN, OUTSIDE_MEETING_A);
    denied.ticks(3);
    expect(denied.doorOpen("door:meeting-a")).toBe(false);

    const allowed = new Harness(privateMeetingA);
    allowed.join(AN, OUTSIDE_MEETING_A, "member", [meetingAZone.zoneId]);
    allowed.ticks(1);
    expect(allowed.doorOpen("door:meeting-a")).toBe(true);
  });

  test("granting access with setZoneAccess opens the door and sends zone:access_changed once", () => {
    const h = new Harness(privateMeetingA);
    h.join(AN, OUTSIDE_MEETING_A);
    h.ticks(2);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
    const res = h.sim.setZoneAccess(AN, [meetingAZone.zoneId], h.now);
    const changed = res.out.filter((o) => o.message.type === "zone:access_changed");
    expect(changed).toHaveLength(1);
    expect(changed[0]?.message).toMatchObject({ zoneIds: [meetingAZone.zoneId] });
    expect(changed[0]?.to).toEqual({ kind: "users", userIds: [AN] });
    h.ticks(1);
    expect(h.doorOpen("door:meeting-a")).toBe(true);
    const again = h.sim.setZoneAccess(AN, [meetingAZone.zoneId], h.now);
    expect(again.out.filter((o) => o.message.type === "zone:access_changed")).toHaveLength(0);
  });

  test("the snapshot lists the zones the receiver may enter", () => {
    const h = new Harness(privateMeetingA);
    h.join(LAN, OUTSIDE_MEETING_A, "member", [meetingAZone.zoneId]);
    expect(h.sim.snapshot(LAN, h.now).zoneAccess).toEqual([meetingAZone.zoneId]);
  });

  test("owners and admins can still enter a private room", () => {
    for (const role of ["owner", "admin"] as const) {
      const h = new Harness(privateMeetingA);
      h.join(AN, OUTSIDE_MEETING_A, role);
      h.ticks(1);
      expect(h.doorOpen("door:meeting-a")).toBe(true);
    }
  });
});

describe("hooks and extra gates", () => {
  test("onOpen and onClose run once per transition and never change the decision", () => {
    const events: string[] = [];
    const h = new Harness(TEAM_OFFICE_MAP_DATA, {
      hooks: {
        onOpen: (d) => events.push(`open ${d.doorKey}`),
        onClose: (d) => events.push(`close ${d.doorKey}`),
      },
    });
    h.join(AN, OUTSIDE_MEETING_A);
    h.ticks(5);
    expect(events).toEqual(["open door:meeting-a"]);
    h.sim.leave(AN, h.now);
    h.ticks(3);
    expect(events).toEqual(["open door:meeting-a", "close door:meeting-a"]);
  });

  test("a gate registered with the sim is asked after the built-in gates", () => {
    const night: DoorGate<DoorAvatar> = (door) =>
      door.doorKey === "door:meeting-a" ? { open: false, reason: "night" } : { open: true };
    const h = new Harness(TEAM_OFFICE_MAP_DATA, { gates: [night] });
    h.join(AN, OUTSIDE_MEETING_A);
    h.ticks(3);
    expect(h.doorOpen("door:meeting-a")).toBe(false);
  });

  test("a door never closes on a foot box that overlaps its closed collider", () => {
    const map = createMap(TEAM_OFFICE_MAP_DATA);
    const denyAll: DoorGate = () => ({ open: false, reason: "test" });
    const inFrame = { x: 288, y: 722 };
    const awayButNear = { x: 288, y: 780 };
    map.setDoorOpen("door:pantry", true);
    syncDoors(map, [inFrame], { gates: [denyAll] });
    expect(map.isDoorOpen("door:pantry")).toBe(true);
    syncDoors(map, [awayButNear], { gates: [denyAll] });
    expect(map.isDoorOpen("door:pantry")).toBe(false);
  });

  test("gates run in order and the first denial wins; with no gate proximity decides", () => {
    const map = createMap(TEAM_OFFICE_MAP_DATA);
    const calls: string[] = [];
    const first: DoorGate = () => {
      calls.push("first");
      return { open: false, reason: "first" };
    };
    const second: DoorGate = () => {
      calls.push("second");
      return { open: true };
    };
    syncDoors(map, [OUTSIDE_MEETING_A], { gates: [first, second] });
    expect(map.isDoorOpen("door:meeting-a")).toBe(false);
    expect(calls.every((c) => c === "first")).toBe(true);
    syncDoors(map, [OUTSIDE_MEETING_A]);
    expect(map.isDoorOpen("door:meeting-a")).toBe(true);
  });
});
