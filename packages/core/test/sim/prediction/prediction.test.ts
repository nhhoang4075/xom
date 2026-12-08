import { describe, expect, test } from "bun:test";
import {
  AvatarPredictor,
  createMap,
  type EntryVerdict,
  type MapData,
  SpaceSim,
  syncDoors,
  TEST_MAP_DATA,
  TEST_ZONE_MEETING,
} from "#src/sim/index.ts";

const TICK = 1000 / 15;
const PX_PER_TICK = 160 / 15;
const ALLOW: EntryVerdict = { allow: true };

function make(data: MapData = TEST_MAP_DATA, entry: (z: string) => EntryVerdict = () => ALLOW) {
  const map = createMap(data);
  const p = new AvatarPredictor({ map, entry, syncDoors: (x, y) => syncDoors(map, [{ x, y }]) });
  return p;
}

const end = (p: AvatarPredictor, t: number) => p.position(t + TICK);

function walk(p: AvatarPredictor, dx: number, dy: number, n: number, tick0 = 1, t0 = 0): number {
  let t = t0;
  for (let i = 0; i < n; i++) {
    t += TICK;
    p.record(tick0 + i, { dx, dy }, t);
  }
  return t;
}

describe("AvatarPredictor", () => {
  test("walks 160 px in one second of 15 ticks; diagonal is normalised", () => {
    const a = make();
    a.reset(200, 130, null, 0);
    const t = walk(a, 1, 0, 15);
    expect(end(a, t).x).toBeCloseTo(200 + 160, 3);
    const b = make();
    b.reset(200, 130, null, 0);
    const tb = walk(b, 1, 1, 15);
    expect(end(b, tb).x).toBeCloseTo(200 + 160 * Math.SQRT1_2, 3);
    expect(end(b, tb).y).toBeCloseTo(130 + 160 * Math.SQRT1_2, 3);
  });

  test("facing and walking follow the input on the same tick, without waiting for the server", () => {
    const a = make();
    a.reset(200, 130, null, 0);
    expect(a.facing).toBeNull();
    a.record(1, { dx: 1, dy: 0 }, TICK);
    expect([a.facing, a.moving]).toEqual(["right", true]);
    a.record(2, { dx: -1, dy: 0 }, 2 * TICK);
    expect([a.facing, a.moving]).toEqual(["left", true]);
    a.record(3, { dx: 0, dy: 0 }, 3 * TICK);
    expect([a.facing, a.moving]).toEqual(["left", false]);
  });

  test("intent expires INTENT_TTL_TICKS (4) ticks after its tag", () => {
    const a = make();
    a.reset(200, 130, null, 0);
    a.record(1, { dx: 1, dy: 0 }, TICK);
    for (let tick = 2; tick <= 30; tick++) a.record(tick, null, tick * TICK);
    const t = 30 * TICK;
    expect(end(a, t).x).toBeCloseTo(200 + 5 * PX_PER_TICK, 3);
  });

  test("a wall stops the avatar: foot box 26 px wide against the tile at x = 0..32", () => {
    const a = make();
    a.reset(60, 130, null, 0);
    const t = walk(a, -1, 0, 15);
    expect(end(a, t).x).toBeGreaterThanOrEqual(45);
    expect(end(a, t).x).toBeLessThan(46);
  });

  test("a closed door blocks until its trigger opens it", () => {
    const door = { type: "rect", x: 320, y: 96, w: 32, h: 96 } as const;
    const data = (trigger: boolean): MapData => ({
      ...TEST_MAP_DATA,
      obstacles: [{ shape: door, doorKey: "d", when: "closed" }],
      doors: [
        {
          doorKey: "d",
          areaKey: null,
          zoneKey: null,
          triggers: trigger
            ? [{ type: "rect", x: 250, y: 96, w: 200, h: 96 }]
            : [{ type: "rect", x: 0, y: 0, w: 1, h: 1 }],
        },
      ],
    });
    const closed = make(data(false));
    closed.reset(200, 130, null, 0);
    const t = walk(closed, 1, 0, 15);
    expect(end(closed, t).x).toBeLessThanOrEqual(307);
    expect(end(closed, t).x).toBeGreaterThan(306);
    const opening = make(data(true));
    opening.reset(200, 130, null, 0);
    const t2 = walk(opening, 1, 0, 15);
    expect(end(opening, t2).x).toBeCloseTo(200 + 160, 3);
  });

  test("a locked zone blocks entry at its edge (tile 14 = 448 px)", () => {
    const locked: EntryVerdict = { allow: false, reason: "locked" };
    const a = make(TEST_MAP_DATA, (z) => (z === TEST_ZONE_MEETING ? locked : ALLOW));
    a.reset(400, 130, null, 0);
    const t = walk(a, 1, 0, 15);
    expect(end(a, t).x).toBeLessThan(448);
    expect(end(a, t).x).toBeGreaterThan(447);
    const open = make();
    open.reset(400, 130, null, 0);
    expect(end(open, walk(open, 1, 0, 15)).x).toBeCloseTo(400 + 160, 3);
  });

  test("reconcile drops ticks <= ack, resets to the server position and replays the rest", () => {
    const a = make();
    a.reset(200, 130, null, 0);
    const t = walk(a, 1, 0, 5);
    expect(a.unconfirmed).toBe(5);
    a.reconcile(200 + 3 * PX_PER_TICK, 130, 3, null, t);
    expect(a.unconfirmed).toBe(2);
    expect(end(a, t).x).toBeCloseTo(200 + 5 * PX_PER_TICK, 1);
  });

  test("reconcile is a no-op when the server agrees (rounded position, within 1 px)", () => {
    const a = make();
    a.reset(200, 130, null, 0);
    const t = walk(a, 1, 0, 5);
    const before = end(a, t);
    a.reconcile(Math.round(200 + 5 * PX_PER_TICK), 130, 5, null, t);
    expect(Math.abs(a.position(t + 2000).x - before.x)).toBeLessThan(1);
    expect(a.unconfirmed).toBe(0);
  });

  test("a correction up to 32 px slides, a larger one snaps", () => {
    const small = make();
    small.reset(200, 130, null, 0);
    const t = walk(small, 1, 0, 5);
    const before = small.position(t);
    small.reconcile(200 + 5 * PX_PER_TICK - 20, 130, 5, null, t);
    expect(small.position(t).x).toBeCloseTo(before.x, 1);
    expect(small.position(t + 2000).x).toBeCloseTo(200 + 5 * PX_PER_TICK - 20, 1);

    const big = make();
    big.reset(200, 130, null, 0);
    const tb = walk(big, 1, 0, 5);
    big.reconcile(200 + 5 * PX_PER_TICK - 100, 130, 5, null, tb);
    expect(end(big, tb).x).toBeCloseTo(200 + 5 * PX_PER_TICK - 100, 1);
  });

  test("reset (snapshot) forgets unconfirmed inputs", () => {
    const a = make();
    a.reset(200, 130, null, 0);
    const t = walk(a, 1, 0, 5);
    a.reset(300, 130, null, t);
    expect(a.unconfirmed).toBe(0);
    expect(a.position(t).x).toBe(300);
  });

  test("replay after a delta equals the server position when no input was dropped", () => {
    const uid = "0198b000-0000-7000-8000-000000000001";
    const sim = new SpaceSim({
      spaceId: "0198b000-0000-7000-8000-000000000900",
      map: TEST_MAP_DATA,
      newId: () => "0198c000-0000-7000-8000-000000000001",
      random: () => 0.5,
    });
    const look = {
      body: { itemKey: "body_01" },
      outfit: { itemKey: "outfit_01", variant: "01" },
      hair: { itemKey: "hair_01", variant: "01" },
    };
    sim.join(
      {
        userId: uid,
        handle: "an",
        displayName: "An",
        look,
        role: "member",
        zoneAccess: [],
        savedPosition: { x: 200, y: 130 },
      },
      0,
    );
    const shortId = sim.snapshot(uid, 0).self.shortId;
    const a = make();
    a.reset(200, 130, null, 0);
    let t = 0;
    let ackX = 0;
    let ackY = 0;
    for (let tick = 1; tick <= 10; tick++) {
      t += TICK;
      const input = tick <= 7 ? { dx: 1, dy: 1 } : { dx: 0, dy: 1 };
      sim.move(uid, { tick, ...input }, t);
      a.record(tick, input, t);
      const delta = sim.tick(t).out.find((o) => o.message.type === "avatars:delta");
      if (tick === 6 && delta?.message.type === "avatars:delta") {
        const own = delta.message.avatars.find((row) => row[0] === shortId);
        ackX = own?.[1] ?? 0;
        ackY = own?.[2] ?? 0;
        a.reconcile(ackX, ackY, delta.message.tick, null, t);
      }
    }
    expect(ackX).toBeGreaterThan(200);
    expect(a.unconfirmed).toBe(4);
    const serverNow = sim.avatarOf(uid);
    const predicted = end(a, t);
    expect(Math.abs(predicted.x - (serverNow?.x ?? 0))).toBeLessThan(1.5);
    expect(Math.abs(predicted.y - (serverNow?.y ?? 0))).toBeLessThan(1.5);
  });
});
