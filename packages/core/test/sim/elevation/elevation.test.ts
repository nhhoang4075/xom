import { describe, expect, test } from "bun:test";
import {
  AutoWalk,
  AvatarPredictor,
  builtInDoorGates,
  createMap,
  type DoorZoneSubject,
  HITBOX_H,
  HITBOX_W,
  type MapData,
  nearbyInteractables,
  pathContext,
  SpaceSim,
  syncDoors,
  TICK_MS,
} from "#src/sim/index.ts";
import {
  BRIDGE_EAST,
  BRIDGE_WEST,
  DECK,
  ELEVATION_MAP,
  ELEVATION_MAP_WITH_LEDGE,
  STAGE,
  STAGE_STAIRS,
} from "./elevation-map.ts";

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const AN = uid(1);
const MINH = uid(2);
const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};
const HALF_W = HITBOX_W / 2;
const stopsAt = (value: number, edge: number) => expect(Math.abs(value - edge)).toBeLessThanOrEqual(1);

class Harness {
  readonly sim: SpaceSim;
  now = 1_000_000;

  constructor(data: MapData = ELEVATION_MAP) {
    this.sim = new SpaceSim({ spaceId: uid(900), map: data, newId: () => uid(901), random: () => 0.5 });
  }

  join(userId: string, at: { x: number; y: number; elevation?: number }) {
    return this.sim.join(
      { userId, handle: "u", displayName: "U", look, role: "member", savedPosition: at },
      this.now,
    );
  }

  hold(userId: string, dx: number, dy: number, ticks: number) {
    const rows: [number, number, number, number, number][] = [];
    for (let i = 0; i < ticks; i++) {
      this.sim.move(userId, { tick: this.sim.currentTick + 1, dx, dy }, this.now);
      this.now += TICK_MS;
      for (const o of this.sim.tick(this.now).out)
        if (o.message.type === "avatars:delta") rows.push(...o.message.avatars);
    }
    return rows;
  }

  at(userId: string) {
    const a = this.sim.avatarOf(userId);
    if (!a) throw new Error("avatar missing");
    return a;
  }
}

describe("stairs: climbing and turning back (spec/12 §3.2)", () => {
  test("walking up the stage stairs from the lower end ends on the stage at elevation 1, and down again at 0", () => {
    const h = new Harness();
    h.join(AN, { x: 352, y: 320 });
    expect(h.at(AN).elevation).toBe(0);
    const rows = h.hold(AN, 0, -1, 25);
    const top = h.at(AN);
    expect(top.elevation).toBe(1);
    stopsAt(top.y, STAGE.y + HITBOX_H);
    expect(rows.at(-1)?.[3]).toBe(1);
    h.hold(AN, 0, 1, 25);
    const back = h.at(AN);
    expect(back.elevation).toBe(0);
    expect(back.y).toBeGreaterThan(STAGE_STAIRS.y + STAGE_STAIRS.h);
  });

  test("on the stairs the elevation is still the one entered with; turning back keeps it", () => {
    const h = new Harness();
    h.join(AN, { x: 352, y: 320 });
    h.hold(AN, 0, -1, 8);
    const mid = h.at(AN);
    expect(mid.y).toBeLessThan(STAGE_STAIRS.y + STAGE_STAIRS.h);
    expect(mid.y).toBeGreaterThan(STAGE_STAIRS.y);
    expect(mid.elevation).toBe(0);
    h.hold(AN, 0, 1, 10);
    expect(h.at(AN).elevation).toBe(0);
    expect(h.at(AN).y).toBeGreaterThan(STAGE_STAIRS.y + STAGE_STAIRS.h);

    h.join(MINH, { x: 352, y: 150, elevation: 1 });
    h.hold(MINH, 0, 1, 5);
    const down = h.at(MINH);
    expect(down.y).toBeGreaterThan(STAGE_STAIRS.y);
    expect(down.elevation).toBe(1);
    h.hold(MINH, 0, -1, 8);
    expect(h.at(MINH).elevation).toBe(1);
    expect(h.at(MINH).y).toBeLessThan(STAGE_STAIRS.y);
  });

  test("a solid stage blocks the ground under it with its ground collider", () => {
    const h = new Harness();
    h.join(AN, { x: 290, y: 260 });
    h.hold(AN, 0, -1, 15);
    stopsAt(h.at(AN).y, STAGE.y + STAGE.h + HITBOX_H);
    expect(h.at(AN).elevation).toBe(0);
  });
});

describe("stairs: both sides closed, only the right end lets in (spec/12 §3.2)", () => {
  test("no side entry: an avatar beside the stairs stops at the side edge", () => {
    const h = new Harness();
    h.join(AN, { x: 260, y: 230 });
    h.hold(AN, 1, 0, 10);
    stopsAt(h.at(AN).x, STAGE_STAIRS.x - HALF_W);
    h.join(MINH, { x: 440, y: 230 });
    h.hold(MINH, -1, 0, 10);
    stopsAt(h.at(MINH).x, STAGE_STAIRS.x + STAGE_STAIRS.w + HALF_W);
  });

  test("an avatar on the stairs cannot leave through a side", () => {
    const h = new Harness();
    h.join(AN, { x: 352, y: 230 });
    h.hold(AN, 1, 0, 10);
    stopsAt(h.at(AN).x, STAGE_STAIRS.x + STAGE_STAIRS.w - HALF_W);
  });

  test("ground: the upper end of the bridge stairs, reached from under the deck, refuses entry", () => {
    const h = new Harness();
    h.join(AN, { x: 620, y: 270 });
    h.hold(AN, -1, 0, 10);
    stopsAt(h.at(AN).x, BRIDGE_WEST.x + BRIDGE_WEST.w + HALF_W);
    expect(h.at(AN).elevation).toBe(0);
  });

  test("elevation 1: the lower end of the bridge stairs, reached from a ledge at elevation 1, refuses entry", () => {
    const h = new Harness(ELEVATION_MAP_WITH_LEDGE);
    h.join(AN, { x: 470, y: 270, elevation: 1 });
    expect(h.at(AN).elevation).toBe(1);
    h.hold(AN, 1, 0, 10);
    stopsAt(h.at(AN).x, BRIDGE_WEST.x - HALF_W);
    expect(h.at(AN).elevation).toBe(1);
  });
});

describe("bridge: one avatar above, another below (spec/12 §3.2)", () => {
  test("the ground under a bridge is walkable at elevation 0 while the deck holds elevation 1", () => {
    const h = new Harness();
    h.join(AN, { x: 672, y: 400 });
    h.join(MINH, { x: 672, y: 270, elevation: 1 });
    h.hold(AN, 0, -1, 25);
    expect(h.at(AN).elevation).toBe(0);
    expect(h.at(AN).y).toBeLessThan(DECK.y);
    h.hold(MINH, 0, -1, 5);
    stopsAt(h.at(MINH).y, DECK.y + HITBOX_H);
    expect(h.at(MINH).elevation).toBe(1);
  });

  test("crossing the bridge goes up the west stairs, over the deck and down the east stairs", () => {
    const h = new Harness();
    h.join(AN, { x: 470, y: 256 });
    h.hold(AN, 1, 0, 15);
    expect(h.at(AN).x).toBeGreaterThan(DECK.x);
    expect(h.at(AN).elevation).toBe(1);
    h.hold(AN, 1, 0, 30);
    expect(h.at(AN).x).toBeGreaterThan(BRIDGE_EAST.x + BRIDGE_EAST.w);
    expect(h.at(AN).elevation).toBe(0);
  });

  test("hearing and seeing stay 2D: people above and below the deck are near each other", () => {
    const h = new Harness();
    h.join(AN, { x: 672, y: 270 });
    h.join(MINH, { x: 672, y: 270, elevation: 1 });
    expect(h.sim.nearbyUserIds(AN)).toEqual([MINH]);
  });
});

describe("elevation is decided by the server only", () => {
  test("a move message carrying an elevation is ignored", () => {
    const h = new Harness();
    h.join(AN, { x: 672, y: 270 });
    h.sim.handle(
      AN,
      { type: "avatar:move", tick: h.sim.currentTick + 1, dx: 1, dy: 0, elevation: 1 } as never,
      h.now,
    );
    h.now += TICK_MS;
    h.sim.tick(h.now);
    expect(h.at(AN).elevation).toBe(0);
  });

  test("the saved position keeps its elevation; a spot no longer standable falls back to spawn", () => {
    const h = new Harness();
    h.join(AN, { x: 352, y: 150, elevation: 1 });
    expect(h.at(AN)).toMatchObject({ x: 352, y: 150, elevation: 1 });
    expect(h.sim.snapshot(AN, h.now).avatars[0]?.elevation).toBe(1);
    h.join(MINH, { x: 352, y: 150 });
    expect(h.at(MINH).elevation).toBe(0);
    expect(Math.hypot(h.at(MINH).x - 112, h.at(MINH).y - 400)).toBeLessThanOrEqual(64);
    h.join(uid(3), { x: 120, y: 300, elevation: 1 });
    expect(h.at(uid(3)).elevation).toBe(0);
    expect(h.at(uid(3)).y).not.toBe(300);
  });

  test("avatar:joined carries the elevation", () => {
    const h = new Harness();
    h.join(AN, { x: 112, y: 400 });
    const joined = h
      .join(MINH, { x: 672, y: 270, elevation: 1 })
      .out.find((o) => o.message.type === "avatar:joined");
    expect(joined?.message.type === "avatar:joined" && joined.message.avatar.elevation).toBe(1);
  });
});

describe("items, doors and press-to-use areas belong to one elevation", () => {
  test("only the interact area on the avatar's elevation is offered", () => {
    const map = createMap(ELEVATION_MAP);
    const keys = (elevation: number) =>
      nearbyInteractables(map.interactables, 672, 270, 3, elevation).map(
        (n) => n.interactable.interactableKey,
      );
    expect(keys(0)).toEqual(["under-deck-cabinet"]);
    expect(keys(1)).toEqual(["deck-board"]);
  });

  test("a door on the deck opens for an avatar on the deck, not for one below it", () => {
    const map = createMap({
      ...ELEVATION_MAP,
      doors: [
        {
          doorKey: "deck-door",
          triggers: [{ type: "rect", ...DECK }],
          areaKey: null,
          zoneKey: null,
          elevation: 1,
        },
      ],
    });
    syncDoors(map, [{ x: 672, y: 270, elevation: 0 }]);
    expect(map.isDoorOpen("deck-door")).toBe(false);
    syncDoors(map, [{ x: 672, y: 270, elevation: 1 }]);
    expect(map.isDoorOpen("deck-door")).toBe(true);
  });
});

describe("prediction over a stair crossing (spec/04 §3)", () => {
  test("the predictor replays a stair exit and agrees with the server on position and elevation", () => {
    const h = new Harness();
    h.join(AN, { x: 352, y: 325 });
    const shortId = h.sim.snapshot(AN, h.now).self.shortId;
    const map = createMap(ELEVATION_MAP);
    const p = new AvatarPredictor({ map, entry: () => ({ allow: true }), syncDoors: () => {} });
    p.reset(352, 325, null, h.now, 0);
    const deltas = new Map<number, [number, number, number]>();
    const LAG = 3;
    for (let tick = 1; tick <= 20; tick++) {
      const input = { dx: 0, dy: -1 };
      h.sim.move(AN, { tick, ...input }, h.now);
      h.now += TICK_MS;
      for (const o of h.sim.tick(h.now).out)
        if (o.message.type === "avatars:delta") {
          const own = o.message.avatars.find((row) => row[0] === shortId);
          if (own) deltas.set(o.message.tick, [own[1], own[2], own[3]]);
        }
      p.record(tick, input, h.now);
      const acked = deltas.get(tick - LAG);
      if (acked) p.reconcile(acked[0], acked[1], tick - LAG, null, h.now, acked[2]);
      const server = h.at(AN);
      expect(p.simulated.elevation).toBe(server.elevation);
      expect(Math.abs(p.simulated.y - server.y)).toBeLessThan(1.5);
    }
    expect(h.at(AN).elevation).toBe(1);
  });
});

describe("click to walk across elevations (spec/12 §3.2)", () => {
  function walkTo(target: { x: number; y: number }) {
    const h = new Harness();
    h.join(AN, { x: 112, y: 400 });
    const map = createMap(ELEVATION_MAP);
    const entry = () => ({ allow: true }) as const;
    const context = () => {
      const a = h.at(AN);
      return pathContext<DoorZoneSubject>({
        map,
        gates: builtInDoorGates(map, entry),
        subject: { x: a.x, y: a.y, elevation: a.elevation, zoneId: a.zoneId },
        entry,
        now: h.now,
      });
    };
    const walk = new AutoWalk({ position: () => h.at(AN), context });
    expect(walk.walkTo(target)).toBe(true);
    let onStairs = false;
    for (let i = 0; i < 400 && walk.walking; i++) {
      const intent = walk.next();
      if (!walk.walking) break;
      h.sim.move(AN, { tick: h.sim.currentTick + 1, ...intent }, h.now);
      h.now += TICK_MS;
      h.sim.tick(h.now);
      const a = h.at(AN);
      const s = STAGE_STAIRS;
      if (a.x > s.x && a.x < s.x + s.w && a.y > s.y && a.y < s.y + s.h) onStairs = true;
    }
    return { end: h.at(AN), onStairs };
  }

  test("a click on the stage walks there through the stairs and ends at elevation 1", () => {
    const { end, onStairs } = walkTo({ x: 352, y: 150 });
    expect(onStairs).toBe(true);
    expect(end.elevation).toBe(1);
    expect(Math.hypot(end.x - 352, end.y - 150)).toBeLessThan(8);
  });

  test("a click where the deck overlaps the ground targets the deck, the topmost elevation", () => {
    const { end } = walkTo({ x: 672, y: 256 });
    expect(end.elevation).toBe(1);
    expect(Math.hypot(end.x - 672, end.y - 256)).toBeLessThan(8);
  });

  test("a click beside the deck stays on the ground", () => {
    const { end } = walkTo({ x: 672, y: 400 });
    expect(end.elevation).toBe(0);
    expect(Math.hypot(end.x - 672, end.y - 400)).toBeLessThan(8);
  });
});
