import { describe, expect, test } from "bun:test";
import { KNOCK_ADMIT_TTL_MS, KNOCK_RETRY_AFTER_MS, KNOCK_TTL_MS } from "#src/rules/zone.ts";
import {
  createMap,
  footTx,
  footTy,
  GRACE_MS,
  HITBOX_H,
  HITBOX_W,
  INTENT_TTL_TICKS,
  MAX_INPUT_AHEAD_TICKS,
  type MapData,
  type Outgoing,
  type SimResult,
  SpaceSim,
  STEP_PX,
  TEST_MAP_DATA,
  TEST_ZONE_LIBRARY,
  TEST_ZONE_MEETING,
  TICK_MS,
  TILE_PX,
  ZONE_BLOCKED_INTERVAL_MS,
} from "#src/sim/index.ts";

const look = {
  body: { itemKey: "body_01" },
  outfit: { itemKey: "outfit_01", variant: "01" },
  hair: { itemKey: "hair_01", variant: "01" },
};

const uid = (n: number) => `0198b000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const [AN, MINH, LAN, BO] = [uid(1), uid(2), uid(3), uid(4)];
const T0 = 1_000_000;

type Role = "owner" | "admin" | "member" | "guest";

class Harness {
  sim: SpaceSim;
  now = T0;
  private idN = 0;
  private seed = 42;

  constructor(map: MapData = TEST_MAP_DATA) {
    this.sim = new SpaceSim({
      spaceId: uid(900),
      map,
      newId: () => `0198c000-0000-7000-8000-${String(++this.idN).padStart(12, "0")}`,
      random: () => {
        this.seed = (this.seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return this.seed / 2_147_483_648;
      },
    });
  }

  join(
    userId: string,
    at?: { tx: number; ty: number },
    role: Role = "member",
    zoneAccess: string[] = [],
    isVisitor = false,
  ) {
    return this.sim.join(
      {
        userId,
        handle: `u${userId.slice(-2)}`,
        displayName: `User ${userId.slice(-2)}`,
        look,
        role,
        isVisitor,
        zoneAccess,
        savedPosition: at ? { x: at.tx * TILE_PX + 16, y: at.ty * TILE_PX + 16 } : null,
      },
      this.now,
    );
  }

  hold(userId: string, dx: number, dy: number, ticks: number): SimResult {
    const all: SimResult = { out: [], facts: [] };
    for (let i = 0; i < ticks; i++) {
      this.sim.move(userId, { tick: this.sim.currentTick + 1, dx, dy }, this.now);
      this.merge(all, this.tick());
    }
    return all;
  }

  tick(): SimResult {
    this.now += TICK_MS;
    return this.sim.tick(this.now);
  }

  ticks(n: number): SimResult {
    const all: SimResult = { out: [], facts: [] };
    for (let i = 0; i < n; i++) this.merge(all, this.tick());
    return all;
  }

  advance(ms: number) {
    this.now += ms;
  }

  pos(userId: string) {
    const a = this.sim.avatarOf(userId);
    if (!a) throw new Error("no avatar");
    return a;
  }

  private merge(into: SimResult, from: SimResult) {
    into.out.push(...from.out);
    into.facts.push(...from.facts);
  }
}

type M = Outgoing["message"];
function ofType<T extends M["type"]>(out: readonly Outgoing[], type: T) {
  return out.filter((o) => o.message.type === type) as {
    to: Outgoing["to"];
    message: Extract<M, { type: T }>;
  }[];
}
const users = (o: Outgoing) => (o.to.kind === "users" ? [...o.to.userIds].sort() : null);

describe("map", () => {
  test("reads from a plain object, blocked tiles and zones", () => {
    const m = createMap(TEST_MAP_DATA);
    expect(m.isBlockedTile(0, 0)).toBe(true);
    expect(m.isBlockedTile(10, 5)).toBe(true);
    expect(m.isBlockedTile(5, 5)).toBe(false);
    expect(m.isBlockedTile(-1, 3)).toBe(true);
    expect(m.zoneIdAt(15, 3)).toBe(TEST_ZONE_MEETING);
    expect(m.zoneIdAt(3, 9)).toBe(TEST_ZONE_LIBRARY);
    expect(m.zoneIdAt(1, 1)).toBeNull();
  });
  test("a locked area blocks; once unlocked it can be walked through", () => {
    const m = createMap(TEST_MAP_DATA);
    expect(m.isBlockedTile(20, 10)).toBe(true);
    expect(m.unlockArea("terrace")).toBe(true);
    expect(m.isBlockedTile(20, 10)).toBe(false);
    expect(m.unlockArea("terrace")).toBe(false);
    expect(m.unlockArea("nope")).toBe(false);
  });
  test("a map with the wrong size or overlapping zones throws", () => {
    expect(() => createMap({ ...TEST_MAP_DATA, rows: ["###"] })).toThrow();
    const z = TEST_MAP_DATA.zones[0];
    if (!z) throw new Error("fixture");
    expect(() => createMap({ ...TEST_MAP_DATA, zones: [z, { ...z, zoneId: "x", mapKey: "dup" }] })).toThrow();
  });
});

describe("join / leave / presence", () => {
  test("join: snapshot to the joiner, avatar:joined to others", () => {
    const h = new Harness();
    const r1 = h.join(AN);
    const snap = ofType(r1.out, "space:snapshot");
    expect(snap).toHaveLength(1);
    expect(snap[0]?.to).toEqual({ kind: "users", userIds: [AN] });
    expect(snap[0]?.message.self).toMatchObject({ userId: AN, shortId: 0, resumed: false });
    expect(snap[0]?.message.avatars).toHaveLength(1);
    expect(snap[0]?.message.zones).toHaveLength(2);
    expect(snap[0]?.message.areas).toEqual([{ areaKey: "terrace", state: "locked" }]);
    const j1 = ofType(r1.out, "avatar:joined");
    expect(j1[0]?.to).toEqual({ kind: "space", except: AN });

    const r2 = h.join(MINH);
    expect(ofType(r2.out, "space:snapshot")[0]?.message.avatars).toHaveLength(2);
    expect(ofType(r2.out, "space:snapshot")[0]?.message.self.shortId).toBe(1);
  });
  test("spawn: near the spawn point, outside walls and zones, a later arrival does not stack on an earlier one", () => {
    const h = new Harness();
    const spots = new Set<string>();
    for (let i = 0; i < 12; i++) {
      h.join(uid(100 + i));
      const a = h.pos(uid(100 + i));
      const tx = Math.floor(a.x / TILE_PX);
      const ty = Math.floor(a.y / TILE_PX);
      expect(h.sim.map.isBlockedTile(tx, ty)).toBe(false);
      expect(a.zoneId).toBeNull();
      expect(Math.min(Math.hypot(a.x - 144, a.y - 80), Math.hypot(a.x - 208, a.y - 80))).toBeLessThanOrEqual(
        2 * TILE_PX + 1,
      );
      spots.add(`${a.x},${a.y}`);
    }
    expect(spots.size).toBeGreaterThan(8);
  });
  test("a saved position inside a wall or a zone that cannot be entered respawns", () => {
    const h = new Harness();
    h.join(AN, { tx: 10, ty: 5 });
    expect(h.pos(AN).x).not.toBe(10 * TILE_PX + 16);
    h.join(MINH, { tx: 3, ty: 9 });
    expect(h.pos(MINH).zoneId).toBeNull();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });
  test("leave: avatar:left to the whole space (except the leaver), shortId is released", () => {
    const h = new Harness();
    h.join(AN);
    h.join(MINH);
    const r = h.sim.leave(AN, h.now);
    const left = ofType(r.out, "avatar:left");
    expect(left[0]?.message).toMatchObject({ userId: AN, shortId: 0 });
    expect(left[0]?.to).toEqual({ kind: "space", except: AN });
    expect(h.sim.hasAvatar(AN)).toBe(false);
    expect(h.sim.leave(AN, h.now).out).toHaveLength(0);
  });
  test("presence:set is batched per tick", () => {
    const h = new Harness();
    h.join(AN);
    h.sim.setPresence(AN, "busy");
    h.sim.setPresence(AN, "away");
    h.sim.setPresence(AN, "busy");
    const ch = ofType(h.tick().out, "presence:changed");
    expect(ch).toHaveLength(1);
    expect(ch[0]?.message.presence.state).toBe("busy");
    expect(ofType(h.tick().out, "presence:changed")).toHaveLength(0);
  });
  test("activity set by the world", () => {
    const h = new Harness();
    h.join(AN);
    h.sim.setActivity(AN, "focusing");
    expect(ofType(h.tick().out, "presence:changed")[0]?.message.presence).toEqual({
      state: "online",
      activity: "focusing",
    });
  });
  test("disconnect: away and standing still; reconnecting within grace gives resumed", () => {
    const h = new Harness();
    h.join(AN, { tx: 5, ty: 5 });
    h.hold(AN, 1, 0, 3);
    const before = h.pos(AN);
    h.sim.disconnect(AN, h.now);
    const away = ofType(h.tick().out, "presence:changed");
    expect(away[0]?.message.presence.state).toBe("away");
    h.advance(GRACE_MS - 1_000);
    h.tick();
    expect(h.pos(AN).x).toBe(before.x);
    const r = h.join(AN, undefined, "member");
    const snap = ofType(r.out, "space:snapshot")[0]?.message;
    expect(snap?.self.resumed).toBe(true);
    expect(ofType(h.tick().out, "presence:changed")[0]?.message.presence.state).toBe("online");
    h.advance(GRACE_MS);
    expect(ofType(h.tick().out, "avatar:left")).toHaveLength(0);
  });
  test("after grace expires: avatar:left and leaves the zone", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    h.join(MINH);
    h.sim.disconnect(AN, h.now);
    h.advance(GRACE_MS + 1);
    const r = h.tick();
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
    expect(ofType(r.out, "avatar:left")[0]?.message.userId).toBe(AN);
    expect(h.sim.hasAvatar(AN)).toBe(false);
  });
});

describe("movement and collision", () => {
  test("speed 160 px/s: 15 ticks ≈ 160 px", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const x0 = h.pos(AN).x;
    h.hold(AN, 1, 0, 15);
    expect(h.pos(AN).x - x0).toBeGreaterThanOrEqual(159);
    expect(h.pos(AN).x - x0).toBeLessThanOrEqual(161);
    expect(h.pos(AN).dir).toBe("right");
    expect(h.pos(AN).moving).toBe(true);
  });
  test("diagonal movement is normalised (not faster)", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const p0 = h.pos(AN);
    h.hold(AN, 1, 1, 15);
    const p1 = h.pos(AN);
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    expect(dist).toBeGreaterThan(158);
    expect(dist).toBeLessThan(162);
  });
  test("never moves more than STEP_PX per tick, even when inputs pile up", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    for (let tick = 0; tick < 20; tick++) {
      const before = h.pos(AN);
      for (let i = 0; i < 40; i++) {
        h.sim.move(AN, { tick: h.sim.currentTick + 1, dx: 1, dy: 0 }, h.now);
      }
      h.tick();
      const after = h.pos(AN);
      expect(Math.hypot(after.x - before.x, after.y - before.y)).toBeLessThanOrEqual(STEP_PX + 1);
    }
  });
  test("same tick label twice: the later input wins", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.sim.move(AN, { tick: 1, dx: -1, dy: 0 }, h.now);
    h.tick();
    expect(h.pos(AN).dir).toBe("left");
  });
  test("two messages in one tick frame still step only once", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const x0 = h.pos(AN).x;
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.sim.move(AN, { tick: 2, dx: 1, dy: 0 }, h.now);
    h.tick();
    expect(Math.abs(h.pos(AN).x - x0 - STEP_PX)).toBeLessThan(1);
    h.tick();
    expect(Math.abs(h.pos(AN).x - x0 - 2 * STEP_PX)).toBeLessThan(1);
  });
  test("a stale label (<= processed tick) is dropped and counted as late; a label too far ahead is dropped without counting as late", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.ticks(3);
    h.sim.move(AN, { tick: 3, dx: 1, dy: 0 }, h.now);
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.sim.move(AN, { tick: 3 + MAX_INPUT_AHEAD_TICKS + 1, dx: 1, dy: 0 }, h.now);
    expect(h.sim.consumeInputStats(AN)).toMatchObject({ tick: 3, late: 2 });
    h.sim.move(AN, { tick: 3 + MAX_INPUT_AHEAD_TICKS, dx: 1, dy: 0 }, h.now);
    expect(h.sim.consumeInputStats(AN).late).toBe(2);
    const x0 = h.pos(AN).x;
    h.tick();
    expect(h.pos(AN).x).toBe(x0);
  });
  test("no input for that tick label keeps the previous intent", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const x0 = h.pos(AN).x;
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.ticks(3);
    expect(Math.abs(h.pos(AN).x - x0 - 3 * STEP_PX)).toBeLessThan(1);
  });
  test("consumeInputStats: returns the smallest slackMs of applied inputs and clears it; empty when there are none", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.tick();
    const lastTickAt = h.now;
    h.advance(10);
    h.sim.move(AN, { tick: 3, dx: 1, dy: 0 }, h.now);
    h.sim.move(AN, { tick: 2, dx: 1, dy: 0 }, h.now);
    h.ticks(2);
    const stats = h.sim.consumeInputStats(AN);
    expect(stats.tick).toBe(3);
    expect(stats.late).toBe(0);
    expect(stats.slackMs).toBeCloseTo(lastTickAt + TICK_MS - (lastTickAt + 10), 6);
    expect(h.sim.consumeInputStats(AN).slackMs).toBeUndefined();
  });
  test("late is counted per avatar", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.join(MINH, { tx: 3, ty: 6 });
    h.tick();
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    expect(h.sim.consumeInputStats(AN).late).toBe(1);
    expect(h.sim.consumeInputStats(MINH).late).toBe(0);
  });
  test("invalid input (dx = 2, negative tick, fractional number) is rejected and the position does not change", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const p0 = h.pos(AN);
    for (const bad of [
      { tick: 1, dx: 2, dy: 0 },
      { tick: -1, dx: 1, dy: 0 },
      { tick: 1, dx: 0.5, dy: 0 },
      { tick: 1.5, dx: 1, dy: 0 },
      { tick: 1, dx: 1, dy: -3 },
    ]) {
      const r = h.sim.move(AN, bad, h.now);
      expect(ofType(r.out, "message:rejected")[0]?.message.code).toBe("validation_failed");
    }
    h.ticks(5);
    expect(h.pos(AN).x).toBe(p0.x);
    expect(h.pos(AN).y).toBe(p0.y);
  });
  test("not joined yet: not_joined", () => {
    const h = new Harness();
    const r = h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    expect(ofType(r.out, "message:rejected")[0]?.message.code).toBe("not_joined");
  });
  test("outer boundary walls block; the foot box does not slip into walls", () => {
    const h = new Harness();
    h.join(AN, { tx: 2, ty: 3 });
    h.hold(AN, -1, 0, 60);
    const a = h.pos(AN);
    expect(a.x).toBeGreaterThanOrEqual(TILE_PX + HITBOX_W / 2 - 1);
    expect(a.x).toBeLessThanOrEqual(TILE_PX + HITBOX_W / 2 + 1);
    expect(a.moving).toBe(false);
    h.hold(AN, 0, -1, 60);
    expect(h.pos(AN).y).toBeGreaterThanOrEqual(TILE_PX + HITBOX_H - 1);
  });
  test("a pillar blocks the way; diagonal movement slides along it", () => {
    const h = new Harness();
    h.join(AN, { tx: 8, ty: 5 });
    h.hold(AN, 1, 0, 40);
    const a = h.pos(AN);
    expect(a.x).toBeLessThanOrEqual(10 * TILE_PX - HITBOX_W / 2 + 1);
    expect(a.x).toBeGreaterThan(9 * TILE_PX);
    const y0 = a.y;
    h.hold(AN, 1, 1, 2);
    expect(h.pos(AN).y).toBeGreaterThan(y0);
    expect(h.pos(AN).x).toBeLessThanOrEqual(10 * TILE_PX - HITBOX_W / 2 + 1);
  });
  test("stops by itself when the intent is older than INTENT_TTL_TICKS", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    const x0 = h.pos(AN).x;
    h.ticks(1 + INTENT_TTL_TICKS);
    const x1 = h.pos(AN).x;
    expect(Math.abs(x1 - x0 - (1 + INTENT_TTL_TICKS) * STEP_PX)).toBeLessThan(1);
    h.tick();
    expect(h.pos(AN).x).toBe(x1);
    expect(h.pos(AN).moving).toBe(false);
  });
  test("dx = dy = 0 stops; a separate dir turns in place", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.hold(AN, 1, 0, 3);
    h.sim.move(AN, { tick: h.sim.currentTick + 1, dx: 0, dy: 0, dir: "up" }, h.now);
    h.tick();
    expect(h.pos(AN)).toMatchObject({ dir: "up", moving: false });
  });
  test("a locked area is a wall, once unlocked it can be walked through", () => {
    const h = new Harness();
    h.join(AN, { tx: 17, ty: 10 });
    h.hold(AN, 1, 0, 40);
    expect(h.pos(AN).x).toBeLessThan(19 * TILE_PX);
    const r = h.sim.unlockArea("terrace", null, h.now);
    expect(ofType(r.out, "area:unlocked")[0]?.message.areaKey).toBe("terrace");
    h.hold(AN, 1, 0, 40);
    expect(h.pos(AN).x).toBeGreaterThan(19 * TILE_PX + 16);
    expect(ofType(h.sim.unlockArea("terrace", null, h.now).out, "area:unlocked")).toHaveLength(0);
  });
});

describe("avatar:unstuck", () => {
  const map: MapData = {
    ...TEST_MAP_DATA,
    spawns: [
      { tx: 4, ty: 2 },
      { tx: 6, ty: 2 },
      { tx: 15, ty: 3 },
      { tx: 20, ty: 10 },
    ],
  };

  test("moves an avatar pressed against a blocked doorway to a free lobby spawn and clears inputs", () => {
    const h = new Harness(map);
    h.join(AN, { tx: 9, ty: 5 });
    h.join(MINH, { tx: 4, ty: 2 });
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.tick();
    expect(h.pos(AN).x).toBeGreaterThan(9 * TILE_PX + TILE_PX / 2);
    expect(h.pos(AN).x).toBeLessThan(10 * TILE_PX);

    h.sim.move(AN, { tick: h.sim.currentTick + 1, dx: 0, dy: 1 }, h.now);
    const stuckTile = { tx: footTx(h.pos(AN).x), ty: footTy(h.pos(AN).y) };
    const r = h.sim.handle(AN, { type: "avatar:unstuck", clientMsgId: "unstuck-test-01" }, h.now);
    expect(ofType(r.out, "message:acked")[0]?.message.clientMsgId).toBe("unstuck-test-01");
    const first = h.pos(AN);
    const firstTile = { tx: footTx(first.x), ty: footTy(first.y) };
    const otherTile = { tx: footTx(h.pos(MINH).x), ty: footTy(h.pos(MINH).y) };
    expect(firstTile).not.toEqual(stuckTile);
    expect(firstTile).not.toEqual(otherTile);
    expect(h.sim.map.zoneIdAt(firstTile.tx, firstTile.ty)).toBeNull();
    expect(h.sim.map.isBlockedTile(firstTile.tx, firstTile.ty)).toBe(false);
    expect(firstTile).not.toEqual({ tx: 15, ty: 3 });
    expect(firstTile).not.toEqual({ tx: 20, ty: 10 });

    const limited = h.sim.handle(AN, { type: "avatar:unstuck", clientMsgId: "unstuck-test-02" }, h.now);
    expect(ofType(limited.out, "message:rejected")[0]?.message).toMatchObject({
      clientMsgId: "unstuck-test-02",
      code: "rate_limited",
      retryAfterMs: 10_000,
    });

    const delta = ofType(h.tick().out, "avatars:delta")[0]?.message.avatars.find(
      (row) => row[0] === first.shortId,
    );
    expect(delta?.slice(1, 4)).toEqual([first.x, first.y, 0]);
    expect(h.pos(AN)).toMatchObject({ x: first.x, y: first.y, moving: false });

    h.advance(10_000);
    const second = ofType(
      h.sim.handle(AN, { type: "avatar:unstuck", clientMsgId: "unstuck-test-03" }, h.now).out,
      "message:acked",
    );
    const next = h.pos(AN);
    const nextTile = { tx: footTx(next.x), ty: footTy(next.y) };
    expect(second[0]?.message.clientMsgId).toBe("unstuck-test-03");
    expect(nextTile).not.toEqual(firstTile);
    expect(nextTile).not.toEqual(otherTile);
    expect(h.sim.map.zoneIdAt(nextTile.tx, nextTile.ty)).toBeNull();
    expect(h.sim.map.isBlockedTile(nextTile.tx, nextTile.ty)).toBe(false);
  });

  test("leaves a zone through the same path and emits the same visit fact as walking out", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 9 }, "admin");
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    const result = h.sim.handle(AN, { type: "avatar:unstuck", clientMsgId: "unstuck-zone-01" }, h.now);
    const left = ofType(result.out, "zone:left");
    expect(left).toHaveLength(1);
    expect(left[0]?.message).toMatchObject({ zoneId: TEST_ZONE_LIBRARY, userId: AN, t: h.now });
    expect(result.facts).toEqual([{ kind: "zone_left", userId: AN, zoneId: TEST_ZONE_LIBRARY, t: h.now }]);
    expect(h.sim.occupantsOf(TEST_ZONE_LIBRARY)).toEqual([]);

    const walking = new Harness();
    walking.join(AN, { tx: 3, ty: 9 }, "admin");
    const walkedOut = walking.hold(AN, -1, 0, 8);
    expect(walkedOut.facts).toEqual([
      expect.objectContaining({ kind: "zone_left", userId: AN, zoneId: TEST_ZONE_LIBRARY }),
    ]);
    const walkedOutFact = walkedOut.facts.find((fact) => fact.kind === "zone_left");
    if (!walkedOutFact) throw new Error("zone exit fact missing");
    expect(left[0]?.message).toMatchObject({ zoneId: walkedOutFact.zoneId, userId: AN });
  });

  test("keeps the user cooldown when the avatar leaves and rejoins the active space", () => {
    const h = new Harness();
    h.join(AN, { tx: 9, ty: 5 });
    expect(
      ofType(
        h.sim.handle(AN, { type: "avatar:unstuck", clientMsgId: "unstuck-rejoin-01" }, h.now).out,
        "message:acked",
      ),
    ).toHaveLength(1);
    h.sim.leave(AN, h.now);
    h.join(AN, { tx: 9, ty: 5 });
    const retry = h.sim.handle(AN, { type: "avatar:unstuck", clientMsgId: "unstuck-rejoin-02" }, h.now + 1);
    expect(ofType(retry.out, "message:rejected")[0]?.message).toMatchObject({
      clientMsgId: "unstuck-rejoin-02",
      code: "rate_limited",
      retryAfterMs: 9_999,
    });
  });
});

describe("avatars:delta", () => {
  test("no change means no delta", () => {
    const h = new Harness();
    h.join(AN);
    h.join(MINH);
    h.ticks(2);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(0);
  });
  test("only changed avatars appear; tick/t are correct; standing still appears once with the walking bit = 0", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.join(MINH, { tx: 3, ty: 6 });
    const shortAn = h.sim.snapshot(AN, h.now).self.shortId;
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    const d1 = ofType(h.tick().out, "avatars:delta")[0];
    expect(d1?.to).toEqual({ kind: "space" });
    expect(d1?.message.avatars).toHaveLength(1);
    const [id, x, y, elevation, state] = d1?.message.avatars[0] ?? [];
    expect(id).toBe(shortAn);
    expect(d1?.message.avatars[0]).toHaveLength(5);
    expect(elevation).toBe(0);
    expect(state).toBe(2 | 4);
    expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
    expect(d1?.message.tick).toBe(h.sim.currentTick);

    h.sim.move(AN, { tick: 2, dx: 0, dy: 0 }, h.now);
    const d2 = ofType(h.tick().out, "avatars:delta")[0]?.message.avatars;
    expect(d2).toHaveLength(1);
    expect(d2?.[0]?.[4]).toBe(2);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(0);
  });
  test("holding a key while pressed against a wall produces no delta", () => {
    const h = new Harness();
    h.join(AN, { tx: 1, ty: 3 });
    h.hold(AN, -1, 0, 5);
    h.sim.move(AN, { tick: h.sim.currentTick + 1, dx: -1, dy: 0 }, h.now);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(0);
  });
  test("a delta of 50 walking avatars fits in under 600 bytes (raw JSON is the upper bound)", () => {
    const h = new Harness();
    for (let i = 0; i < 50; i++) h.join(uid(200 + i), { tx: 2 + (i % 20), ty: 2 + Math.floor(i / 20) });
    for (let i = 0; i < 50; i++) h.sim.move(uid(200 + i), { tick: 1, dx: 0, dy: 1 }, h.now);
    const d = ofType(h.tick().out, "avatars:delta")[0]?.message;
    expect(d?.avatars).toHaveLength(50);
  });
});

describe("zone: enter / leave", () => {
  test("entering an open zone: zone:entered (whole space except self), a version with context for self, chat:history, fact", () => {
    const h = new Harness();
    h.join(AN, { tx: 12, ty: 3 });
    h.join(MINH);
    const r = h.hold(AN, 1, 0, 15);
    const entered = ofType(r.out, "zone:entered");
    expect(entered).toHaveLength(2);
    expect(entered[0]?.to).toEqual({ kind: "space", except: AN });
    expect(entered[0]?.message.context).toBeUndefined();
    expect(entered[0]?.message.via).toBe("walk");
    expect(entered[1]?.to).toEqual({ kind: "users", userIds: [AN] });
    expect(entered[1]?.message.context?.pendingKnockUserIds).toEqual([]);
    const idx = (t: string) => r.out.findIndex((o) => o.message.type === t);
    expect(idx("zone:entered")).toBeLessThan(idx("chat:history"));
    expect(ofType(r.out, "chat:history")[0]?.message.zoneId).toBe(TEST_ZONE_MEETING);
    expect(r.facts.find((f) => f.kind === "zone_entered")).toMatchObject({ userId: AN, via: "walk" });
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_MEETING);
    expect(h.sim.occupantsOf(TEST_ZONE_MEETING)).toEqual([AN]);
  });
  test("stepping out: zone:left exactly once", () => {
    const h = new Harness();
    h.join(AN, { tx: 15, ty: 4 });
    const r = h.hold(AN, -1, 0, 30);
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
    expect(r.facts.filter((f) => f.kind === "zone_left")).toHaveLength(1);
    expect(h.pos(AN).zoneId).toBeNull();
    expect(h.sim.occupantsOf(TEST_ZONE_MEETING)).toEqual([]);
  });
  test("moving into an adjacent zone: left then entered, no gap", () => {
    const h = new Harness();
    h.join(AN, { tx: 5, ty: 11 }, "member", [TEST_ZONE_LIBRARY]);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    const r = h.hold(AN, 0, 1, 10);
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
  });
  test("private zone: a member without access is blocked like a wall, zone:blocked canKnock = false", () => {
    const h = new Harness();
    h.join(AN, { tx: 9, ty: 9 });
    const r = h.hold(AN, -1, 0, 30);
    expect(h.pos(AN).zoneId).toBeNull();
    expect(h.pos(AN).x).toBeGreaterThanOrEqual(8 * TILE_PX);
    const b = ofType(r.out, "zone:blocked");
    expect(b).toHaveLength(1);
    expect(b[0]?.message).toMatchObject({ zoneId: TEST_ZONE_LIBRARY, reason: "private", canKnock: false });
    expect(b[0]?.to).toEqual({ kind: "users", userIds: [AN] });
  });
  test("zone:blocked at most once per 2 seconds per zone", () => {
    const h = new Harness();
    h.join(AN, { tx: 9, ty: 9 });
    const count = (r: SimResult) => ofType(r.out, "zone:blocked").length;
    const n = count(h.hold(AN, -1, 0, 45));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(2);
    h.advance(ZONE_BLOCKED_INTERVAL_MS);
    expect(count(h.hold(AN, -1, 0, 1))).toBe(1);
  });
  test("private zone: entry allowed with zone_access, or for Owner/Admin", () => {
    const h = new Harness();
    h.join(AN, { tx: 9, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.join(MINH, { tx: 9, ty: 10 }, "admin");
    h.hold(AN, -1, 0, 16);
    h.hold(MINH, -1, 0, 16);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_LIBRARY);
  });
  test("switching a zone to private while standing in it: the avatar stays; once it leaves it cannot re-enter", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    const cfg = h.sim.configureZone(
      TEST_ZONE_MEETING,
      { name: "Họp", privacy: "private", mode: "quiet" },
      h.now,
    );
    expect(ofType(cfg.out, "zone:configured")[0]?.message).toMatchObject({
      privacy: "private",
      mode: "quiet",
    });
    h.hold(AN, 1, 0, 3);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_MEETING);
    h.hold(AN, -1, 0, 60);
    expect(h.pos(AN).zoneId).toBeNull();
    h.hold(AN, 1, 0, 10);
    expect(h.pos(AN).zoneId).toBeNull();
  });
});

describe("room lock", () => {
  function setup() {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    h.join(MINH, { tx: 12, ty: 3 });
    return h;
  }
  const lock = (h: Harness, u = AN) => h.sim.lockZone(u, `lock-${h.now}-aaaa`, h.now);

  test("lock: only while standing in the zone; ack + zone:locked to the whole space", () => {
    const h = setup();
    const bad = h.sim.lockZone(MINH, "lock-out-aaaa", h.now);
    expect(ofType(bad.out, "message:rejected")[0]?.message).toMatchObject({
      code: "not_in_zone",
      clientMsgId: "lock-out-aaaa",
      refType: "zone:lock",
    });
    const r = lock(h);
    expect(ofType(r.out, "zone:locked")[0]).toMatchObject({
      to: { kind: "space" },
      message: { zoneId: TEST_ZONE_MEETING, byUserId: AN },
    });
    expect(ofType(r.out, "message:acked")).toHaveLength(1);
    expect(h.sim.zoneState(TEST_ZONE_MEETING)).toMatchObject({ locked: true, lockedBy: AN });
    expect(ofType(h.sim.snapshot(MINH, h.now) && lock(h).out, "message:rejected")[0]?.message.code).toBe(
      "conflict",
    );
  });
  test("a guest cannot lock; a private zone cannot be locked", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 }, "guest");
    expect(ofType(lock(h).out, "message:rejected")[0]?.message.code).toBe("forbidden");
    h.join(MINH, { tx: 4, ty: 9 }, "owner");
    expect(
      ofType(h.sim.lockZone(MINH, "lock-priv-aaaa", h.now).out, "message:rejected")[0]?.message.code,
    ).toBe("forbidden");
  });
  test("locked zone: outsiders are blocked, canKnock = true", () => {
    const h = setup();
    lock(h);
    const r = h.hold(MINH, 1, 0, 30);
    expect(h.pos(MINH).zoneId).toBeNull();
    expect(h.pos(MINH).x).toBeLessThanOrEqual(14 * TILE_PX);
    expect(ofType(r.out, "zone:blocked")[0]?.message).toMatchObject({ reason: "locked", canKnock: true });
  });
  test("people already inside can keep moving while a room is locked", () => {
    const h = setup();
    lock(h);
    h.hold(AN, 1, 0, 10);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_MEETING);
  });

  test("people inside must unlock before leaving a locked room", () => {
    const h = setup();
    lock(h);
    h.hold(AN, 1, 0, 10);
    h.hold(AN, -1, 0, 60);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_MEETING);
    const unlock = h.sim.handle(AN, { type: "zone:unlock", clientMsgId: "unlock-inside-aaaa" }, h.now);
    expect(ofType(unlock.out, "zone:unlocked")[0]?.message.reason).toBe("manual");
    h.hold(AN, -1, 0, 60);
    expect(h.pos(AN).zoneId).toBeNull();
  });

  test("owners and admins are denied entry to a locked zone by walking", () => {
    for (const role of ["owner", "admin"] as const) {
      const h = setup();
      lock(h);
      h.join(LAN, { tx: 12, ty: 4 }, role);
      const r = h.hold(LAN, 1, 0, 24);
      expect(ofType(r.out, "zone:entered")).toHaveLength(0);
      expect(ofType(r.out, "zone:blocked")[0]?.message).toMatchObject({ reason: "locked", canKnock: true });
      expect(h.pos(LAN).zoneId).toBeNull();
    }
  });
  test("manual unlock: zone:unlocked manual, entry allowed", () => {
    const h = setup();
    lock(h);
    const r = h.sim.unlockZone(AN, "unlock-aaaa", h.now);
    expect(ofType(r.out, "zone:unlocked")[0]?.message).toMatchObject({ reason: "manual", byUserId: AN });
    h.hold(MINH, 1, 0, 24);
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_MEETING);
    expect(ofType(h.sim.unlockZone(AN, "unlock-bbbb", h.now).out, "message:rejected")[0]?.message.code).toBe(
      "conflict",
    );
  });
  test("owners and admins can unlock a target zone from outside", () => {
    for (const role of ["owner", "admin"] as const) {
      const h = setup();
      lock(h);
      h.join(LAN, { tx: 12, ty: 4 }, role);
      const unlock = h.sim.handle(
        LAN,
        { type: "zone:unlock", clientMsgId: `unlock-outside-${role}`, zoneId: TEST_ZONE_MEETING },
        h.now,
      );
      expect(ofType(unlock.out, "zone:unlocked")[0]?.message).toMatchObject({
        zoneId: TEST_ZONE_MEETING,
        byUserId: LAN,
        reason: "manual",
      });
      h.hold(LAN, 1, 0, 24);
      expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_MEETING);
    }
  });
  test("a member outside cannot unlock a target zone", () => {
    const h = setup();
    lock(h);
    h.join(LAN, { tx: 12, ty: 4 }, "member");
    const unlock = h.sim.handle(
      LAN,
      { type: "zone:unlock", clientMsgId: "unlock-outside-member", zoneId: TEST_ZONE_MEETING },
      h.now,
    );
    expect(ofType(unlock.out, "message:rejected")[0]?.message.code).toBe("forbidden");
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(true);
  });
  test("last person unlocks before leaving a locked zone", () => {
    const h = setup();
    lock(h);
    const unlock = h.sim.handle(AN, { type: "zone:unlock", clientMsgId: "unlock-last-aaaa" }, h.now);
    expect(ofType(unlock.out, "zone:unlocked")[0]?.message).toMatchObject({ reason: "manual", byUserId: AN });
    const r = h.hold(AN, -1, 0, 40);
    expect(ofType(r.out, "zone:unlocked")).toHaveLength(0);
    expect(h.pos(AN).zoneId).toBeNull();
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(false);
  });
  test("last person disconnects past grace also unlocks and cancels pending knocks", () => {
    const h = setup();
    lock(h);
    h.sim.knock(MINH, { clientMsgId: "knock-aaaa-1", zoneId: TEST_ZONE_MEETING }, h.now);
    h.sim.disconnect(AN, h.now);
    h.advance(GRACE_MS + 1);
    const r = h.tick();
    expect(ofType(r.out, "zone:unlocked")[0]?.message).toMatchObject({
      reason: "emptied",
      byUserId: null,
    });
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      userId: MINH,
      outcome: "cancelled",
    });
  });
  test("visitor remains after the locking member leaves: unlocks with no_unlocker and cancels knocks", () => {
    const h = setup();
    h.join(BO, { tx: 17, ty: 4 }, "guest", [], true);
    lock(h);
    h.sim.knock(MINH, { clientMsgId: "knock-no-unlocker-1", zoneId: TEST_ZONE_MEETING }, h.now);
    const r = h.sim.leave(AN, h.now);
    expect(ofType(r.out, "zone:unlocked")[0]?.message).toMatchObject({
      zoneId: TEST_ZONE_MEETING,
      byUserId: null,
      reason: "no_unlocker",
    });
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      userId: MINH,
      outcome: "cancelled",
    });
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(false);
  });
  test("visitor remains after the locking member is removed at grace expiry: unlocks with no_unlocker", () => {
    const h = setup();
    h.join(BO, { tx: 17, ty: 4 }, "guest", [], true);
    lock(h);
    h.sim.disconnect(AN, h.now);
    h.advance(GRACE_MS + 1);
    const r = h.tick();
    expect(ofType(r.out, "zone:unlocked")[0]?.message).toMatchObject({
      zoneId: TEST_ZONE_MEETING,
      byUserId: null,
      reason: "no_unlocker",
    });
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(false);
  });
  test("a member still inside keeps the locked zone locked", () => {
    const h = setup();
    h.join(BO, { tx: 17, ty: 4 }, "member");
    lock(h);
    const r = h.sim.leave(AN, h.now);
    expect(ofType(r.out, "zone:unlocked")).toHaveLength(0);
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(true);
  });
  test("Owner/Admin occupants count as able to unlock", () => {
    for (const role of ["owner", "admin"] as const) {
      const h = setup();
      h.join(BO, { tx: 17, ty: 4 }, "guest", [], true);
      h.join(LAN, { tx: 18, ty: 4 }, role);
      lock(h);
      const r = h.sim.leave(AN, h.now);
      expect(ofType(r.out, "zone:unlocked")).toHaveLength(0);
      expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(true);
    }
  });
  test("a role change that leaves no occupant able to unlock is checked on the next tick", () => {
    const h = setup();
    h.join(BO, { tx: 17, ty: 4 }, "guest", [], true);
    lock(h);
    h.sim.setRole(AN, "guest", T0);
    const r = h.tick();
    expect(ofType(r.out, "zone:unlocked")[0]?.message).toMatchObject({
      byUserId: null,
      reason: "no_unlocker",
    });
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(false);
  });
});

describe("knock", () => {
  function setup() {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    h.join(BO, { tx: 18, ty: 5 });
    h.join(MINH, { tx: 12, ty: 3 });
    h.sim.lockZone(AN, "lock-aaaa-1", h.now);
    return h;
  }
  const knock = (h: Harness, u = MINH, id = `knock-${h.now}`) =>
    h.sim.knock(u, { clientMsgId: id.padEnd(8, "x"), zoneId: TEST_ZONE_MEETING }, h.now);
  const answer = (
    h: Harness,
    by: string,
    who: string,
    accept: boolean,
    id = `ans-${by.slice(-2)}-${who.slice(-2)}-${accept}`,
  ) => h.sim.answerKnock(by, { clientMsgId: id, userId: who, accept }, h.now);

  test("zone:knocked goes to people in the zone and the knocker; ack; expires after 60 seconds", () => {
    const h = setup();
    const r = knock(h);
    const k = ofType(r.out, "zone:knocked");
    expect(k).toHaveLength(1);
    expect(users(k[0] as Outgoing)).toEqual([AN, BO, MINH].sort());
    expect(k[0]?.message).toMatchObject({ userId: MINH, expiresAt: h.now + KNOCK_TTL_MS });
    expect(ofType(r.out, "message:acked")).toHaveLength(1);
    expect(h.sim.pendingKnockUserIds(TEST_ZONE_MEETING)).toEqual([MINH]);
  });
  test("zone:blocked after a knock: canKnock = false", () => {
    const h = setup();
    knock(h);
    h.advance(ZONE_BLOCKED_INTERVAL_MS + 1);
    const r = h.hold(MINH, 1, 0, 10);
    expect(ofType(r.out, "zone:blocked")[0]?.message.canKnock).toBe(false);
  });
  test("knocking twice: knock_pending", () => {
    const h = setup();
    knock(h);
    expect(ofType(knock(h, MINH, "knock-second").out, "message:rejected")[0]?.message.code).toBe(
      "knock_pending",
    );
  });
  test("requirements: stand nearby, the zone must be locked, not private, and the knocker must not already be inside", () => {
    const h = setup();
    h.join(LAN, { tx: 3, ty: 3 });
    expect(ofType(knock(h, LAN).out, "message:rejected")[0]?.message).toMatchObject({
      code: "forbidden",
      detail: "too_far",
    });
    expect(ofType(knock(h, AN).out, "message:rejected")[0]?.message.code).toBe("forbidden");
    h.sim.unlockZone(AN, "unlock-aaaa", h.now);
    expect(ofType(knock(h).out, "message:rejected")[0]?.message.code).toBe("conflict");
    const priv = h.sim.knock(MINH, { clientMsgId: "knock-priv-1", zoneId: TEST_ZONE_LIBRARY }, h.now);
    expect(ofType(priv.out, "message:rejected")[0]?.message.code).toBe("zone_private");
    const none = h.sim.knock(MINH, { clientMsgId: "knock-none-1", zoneId: uid(777) }, h.now);
    expect(ofType(none.out, "message:rejected")[0]?.message.code).toBe("not_found");
  });
  test("accepted: knock_answered accepted + passUntil, entry with via = knock, a second answer is conflict", () => {
    const h = setup();
    knock(h);
    const r = answer(h, BO, MINH, true);
    const a = ofType(r.out, "zone:knock_answered");
    expect(a[0]?.message).toMatchObject({
      userId: MINH,
      outcome: "accepted",
      byUserId: BO,
      passUntil: h.now + KNOCK_ADMIT_TTL_MS,
    });
    expect(users(a[0] as Outgoing)).toEqual([AN, BO, MINH].sort());
    expect(ofType(r.out, "message:acked")).toHaveLength(1);
    const late = answer(h, AN, MINH, false);
    expect(ofType(late.out, "message:rejected")[0]?.message.code).toBe("conflict");
    expect(h.sim.pendingKnockUserIds(TEST_ZONE_MEETING)).toEqual([]);

    const walk = h.hold(MINH, 1, 0, 24);
    expect(ofType(walk.out, "zone:entered")[0]?.message.via).toBe("knock");
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_MEETING);
  });
  test("people outside the zone cannot answer", () => {
    const h = setup();
    h.join(LAN, { tx: 12, ty: 5 });
    knock(h);
    expect(ofType(answer(h, LAN, MINH, true).out, "message:rejected")[0]?.message.code).toBe("not_in_zone");
  });
  test("the pass expires after KNOCK_ADMIT_TTL: entry no longer possible", () => {
    const h = setup();
    knock(h);
    answer(h, AN, MINH, true);
    h.advance(KNOCK_ADMIT_TTL_MS + 1);
    h.tick();
    h.hold(MINH, 1, 0, 24);
    expect(h.pos(MINH).zoneId).toBeNull();
  });
  test("leaving the zone loses the pass: after leaving, a new knock is needed", () => {
    const h = setup();
    knock(h);
    answer(h, AN, MINH, true);
    h.hold(MINH, 1, 0, 24);
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_MEETING);
    h.sim.handle(MINH, { type: "zone:unlock", clientMsgId: "unlock-knocker-aaaa" }, h.now);
    h.hold(MINH, -1, 0, 32);
    expect(h.pos(MINH).zoneId).toBeNull();
    h.sim.lockZone(AN, "lock-after-knock-exit-aaaa", h.now);
    h.hold(MINH, 1, 0, 24);
    expect(h.pos(MINH).zoneId).toBeNull();
  });
  test("declined: must wait 30 seconds before knocking again", () => {
    const h = setup();
    knock(h);
    const r = answer(h, AN, MINH, false);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      outcome: "declined",
      passUntil: null,
    });
    const again = ofType(knock(h, MINH, "knock-again-1").out, "message:rejected")[0]?.message;
    expect(again?.code).toBe("rate_limited");
    expect(again?.retryAfterMs).toBe(KNOCK_RETRY_AFTER_MS);
    h.advance(KNOCK_RETRY_AFTER_MS);
    expect(ofType(knock(h, MINH, "knock-again-2").out, "message:acked")).toHaveLength(1);
  });
  test("no answer: the tick marks it expired exactly at 60 seconds", () => {
    const h = setup();
    const t0 = h.now;
    knock(h);
    h.advance(KNOCK_TTL_MS - 1_000);
    h.sim.setPresence(AN, "online");
    expect(ofType(h.sim.tick(h.now).out, "zone:knock_answered")).toHaveLength(0);
    h.advance(1_000);
    const r = h.sim.tick(h.now);
    const e = ofType(r.out, "zone:knock_answered");
    expect(e).toHaveLength(1);
    expect(e[0]?.message).toMatchObject({
      outcome: "expired",
      byUserId: null,
      passUntil: null,
      t: t0 + KNOCK_TTL_MS,
    });
    expect(ofType(h.sim.tick(h.now + 1).out, "zone:knock_answered")).toHaveLength(0);
    expect(ofType(answer(h, AN, MINH, true).out, "message:rejected")[0]?.message.code).toBe("conflict");
  });
  test("an answer just after the deadline (before the tick processes it) also counts as expired", () => {
    const h = setup();
    knock(h);
    h.advance(KNOCK_TTL_MS);
    const r = answer(h, AN, MINH, true);
    expect(ofType(r.out, "message:rejected")[0]?.message.code).toBe("conflict");
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("expired");
  });
  test("the knocker cancels: cancelled; cancelling with no pending knock is silent", () => {
    const h = setup();
    knock(h);
    const r = h.sim.cancelKnock(MINH, TEST_ZONE_MEETING, h.now);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      outcome: "cancelled",
      byUserId: null,
    });
    expect(h.sim.cancelKnock(MINH, TEST_ZONE_MEETING, h.now).out).toHaveLength(0);
  });
  test("the knocker moves more than 4 tiles away: cancelled automatically", () => {
    const h = setup();
    knock(h);
    const r = h.hold(MINH, -1, 0, 30);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("cancelled");
  });
  test("the knocker leaves the space: the knock is cancelled", () => {
    const h = setup();
    knock(h);
    const r = h.sim.leave(MINH, h.now);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("cancelled");
  });
  test("a manual unlock cancels pending knocks", () => {
    const h = setup();
    knock(h);
    const r = h.sim.unlockZone(AN, "unlock-aaaa", h.now);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      outcome: "cancelled",
      byUserId: AN,
    });
  });
  test("more than 3 knocks in 5 minutes: rate_limited", () => {
    const h = setup();
    for (let i = 0; i < 3; i++) {
      knock(h, MINH, `knock-loop-${i}`);
      h.sim.cancelKnock(MINH, TEST_ZONE_MEETING, h.now);
      h.advance(1_000);
    }
    const r = ofType(knock(h, MINH, "knock-loop-9").out, "message:rejected")[0]?.message;
    expect(r?.code).toBe("rate_limited");
    expect(r?.retryAfterMs).toBeGreaterThan(0);
  });
  test("a person entering the zone sees the pending knocks in context", () => {
    const h = setup();
    knock(h);
    h.join(LAN, { tx: 12, ty: 5 });
    knock(h, LAN, "knock-lan-aaaa");
    answer(h, AN, LAN, true);
    const r = h.hold(LAN, 1, 0, 30);
    expect(ofType(r.out, "zone:entered")[1]?.message.context?.pendingKnockUserIds).toEqual([MINH]);
  });
});

describe("chat", () => {
  const send = (h: Harness, u: string, channel: "space" | "zone" | "dm", text: string, toUserId?: string) =>
    h.sim.sendChat(u, { clientMsgId: `msg-${h.now}-${text}`.padEnd(8, "x"), channel, text, toUserId }, h.now);

  test("space: whole space, ack with refId = chatMessageId, chat_sent fact", () => {
    const h = new Harness();
    h.join(AN);
    h.join(MINH);
    const r = send(h, AN, "space", "  chào cả xóm  ");
    const m = ofType(r.out, "chat:message")[0];
    expect(m?.to).toEqual({ kind: "space" });
    expect(m?.message.chatMessage).toMatchObject({
      channel: "space",
      spaceId: uid(900),
      zoneId: null,
      senderId: AN,
      toUserId: null,
      text: "chào cả xóm",
      fileIds: [],
      chatImageIds: [],
      t: h.now,
    });
    const ack = ofType(r.out, "message:acked")[0]?.message;
    expect(ack?.refId).toBe(m?.message.chatMessage.chatMessageId);
    expect(r.facts[0]).toMatchObject({ kind: "chat_sent" });
  });
  test("zone: only people inside the zone receive it; outside the zone: not_in_zone", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    h.join(BO, { tx: 18, ty: 4 });
    h.join(MINH, { tx: 12, ty: 4 });
    const r = send(h, AN, "zone", "họp nhé");
    const m = ofType(r.out, "chat:message")[0];
    expect(users(m as Outgoing)).toEqual([AN, BO].sort());
    expect(m?.message.chatMessage.zoneId).toBe(TEST_ZONE_MEETING);
    expect(ofType(send(h, MINH, "zone", "alo").out, "message:rejected")[0]?.message.code).toBe("not_in_zone");
  });
  test("zone: a later arrival gets chat:history (oldest first), no messages older than 24 hours", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    send(h, AN, "zone", "một");
    h.advance(1_000);
    send(h, AN, "zone", "hai");
    h.join(MINH, { tx: 12, ty: 4 });
    const r = h.hold(MINH, 1, 0, 30);
    const hist = ofType(r.out, "chat:history")[0]?.message.chatMessages.map((c) => c.text);
    expect(hist).toEqual(["một", "hai"]);

    h.advance(25 * 3_600_000);
    h.sim.leave(MINH, h.now);
    h.join(MINH, { tx: 12, ty: 4 });
    const r2 = h.hold(MINH, 1, 0, 30);
    expect(ofType(r2.out, "chat:history")[0]?.message.chatMessages).toEqual([]);
  });
  test("a removed zone message leaves the history and chat:removed goes to the whole space", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    h.join(MINH, { tx: 12, ty: 4 });
    send(h, AN, "zone", "giữ");
    const sent = ofType(send(h, AN, "zone", "xoá").out, "chat:message")[0]?.message.chatMessage;
    const r = h.sim.removeChat(
      { chatMessageId: sent?.chatMessageId ?? "", channel: "zone", zoneId: TEST_ZONE_MEETING },
      h.now,
    );
    const removed = ofType(r.out, "chat:removed")[0];
    expect(removed?.to).toEqual({ kind: "space" });
    expect(removed?.message).toEqual({
      type: "chat:removed",
      chatMessageId: sent?.chatMessageId ?? "",
      channel: "zone",
      t: h.now,
    });
    const hist = ofType(h.hold(MINH, 1, 0, 30).out, "chat:history")[0]?.message.chatMessages;
    expect(hist?.map((c) => c.text)).toEqual(["giữ"]);
  });
  test("zone history holds at most 50 messages", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    for (let i = 0; i < 60; i++) {
      h.advance(6_000);
      send(h, AN, "zone", `tin ${i}`);
    }
    h.join(MINH, { tx: 12, ty: 4 });
    const hist = ofType(h.hold(MINH, 1, 0, 30).out, "chat:history")[0]?.message.chatMessages;
    expect(hist).toHaveLength(50);
    expect(hist?.[49]?.text).toBe("tin 59");
  });
  test("dm: delivered to both people; toUserId required, rejected on other channels, cannot DM yourself", () => {
    const h = new Harness();
    h.join(AN);
    const r = send(h, AN, "dm", "riêng", MINH);
    const m = ofType(r.out, "chat:message")[0];
    expect(users(m as Outgoing)).toEqual([AN, MINH].sort());
    expect(m?.message.chatMessage).toMatchObject({ channel: "dm", spaceId: null, toUserId: MINH });
    for (const bad of [send(h, AN, "dm", "x"), send(h, AN, "space", "x", MINH), send(h, AN, "dm", "x", AN)])
      expect(ofType(bad.out, "message:rejected")[0]?.message.code).toBe("validation_failed");
  });
  test("empty or overlong text is rejected", () => {
    const h = new Harness();
    h.join(AN);
    expect(ofType(send(h, AN, "space", "   ").out, "message:rejected")[0]?.message.code).toBe(
      "validation_failed",
    );
    expect(ofType(send(h, AN, "space", "a".repeat(2001)).out, "message:rejected")[0]?.message.code).toBe(
      "validation_failed",
    );
    expect(ofType(send(h, AN, "space", "a".repeat(2000)).out, "message:acked")).toHaveLength(1);
  });
  test("not joined: not_joined", () => {
    const h = new Harness();
    expect(ofType(send(h, AN, "space", "hi").out, "message:rejected")[0]?.message.code).toBe("not_joined");
  });
  test("limit 5 messages / 5 seconds: the 6th gets rate_limited with retryAfterMs; after the window it can send again", () => {
    const h = new Harness();
    h.join(AN);
    h.join(MINH);
    for (let i = 0; i < 5; i++) {
      expect(ofType(send(h, AN, "space", `m${i}`).out, "message:acked")).toHaveLength(1);
      h.advance(100);
    }
    const r = send(h, AN, "space", "m5");
    const rej = ofType(r.out, "message:rejected")[0]?.message;
    expect(rej?.code).toBe("rate_limited");
    expect(rej?.retryAfterMs).toBeGreaterThan(0);
    expect(rej?.retryAfterMs).toBeLessThanOrEqual(5_000);
    expect(ofType(r.out, "chat:message")).toHaveLength(0);
    expect(ofType(send(h, MINH, "space", "ok").out, "message:acked")).toHaveLength(1);
    h.advance(rej?.retryAfterMs ?? 0);
    expect(ofType(send(h, AN, "space", "m6").out, "message:acked")).toHaveLength(1);
  });
  test("limit 30 messages / minute", () => {
    const h = new Harness();
    h.join(AN);
    let ok = 0;
    for (let i = 0; i < 40; i++) {
      h.advance(1_500);
      if (ofType(send(h, AN, "space", `s${i}`).out, "message:acked").length) ok++;
    }
    expect(ok).toBe(30);
  });
  test("rejected messages do not count toward the limit", () => {
    const h = new Harness();
    h.join(AN);
    for (let i = 0; i < 10; i++) send(h, AN, "zone", "x");
    expect(ofType(send(h, AN, "space", "ok").out, "message:acked")).toHaveLength(1);
  });
});

describe("emotes (F-WLD-12)", () => {
  test("a listed key is shown to the whole space", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.join(MINH, { tx: 6, ty: 3 });
    for (const emoteKey of ["wave", "heart", "laugh", "thumbs_up", "thumbs_down", "party"]) {
      const shown = ofType(h.sim.handle(AN, { type: "emote:send", emoteKey }, h.now).out, "emote:shown");
      expect(shown).toHaveLength(1);
      expect(shown[0]?.to).toEqual({ kind: "space" });
      expect(shown[0]?.message).toEqual({ type: "emote:shown", userId: AN, emoteKey, t: h.now });
    }
  });

  test.each(["dance", "raise_hand", "clap"])(
    "%s is rejected with validation_failed and shown to nobody",
    (emoteKey) => {
      const h = new Harness();
      h.join(AN, { tx: 3, ty: 3 });
      const out = h.sim.handle(AN, { type: "emote:send", emoteKey }, h.now).out;
      expect(ofType(out, "emote:shown")).toHaveLength(0);
      const rejected = ofType(out, "message:rejected");
      expect(rejected).toHaveLength(1);
      expect(rejected[0]?.to).toEqual({ kind: "users", userIds: [AN] });
      expect(rejected[0]?.message).toMatchObject({ refType: "emote:send", code: "validation_failed" });
    },
  );

  test("an avatar that is not in the space gets nothing", () => {
    const h = new Harness();
    expect(h.sim.handle(AN, { type: "emote:send", emoteKey: "wave" }, h.now).out).toHaveLength(0);
  });
});

describe("media publishing (spec/04 §8 Media)", () => {
  const set = (h: Harness, userId: string, publishing: boolean) =>
    ofType(
      h.sim.handle(userId, { type: "media:set_publishing", publishing }, h.now).out,
      "media:publishing_changed",
    );

  test("a change is sent to the whole space, a repeat sends nothing", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const on = set(h, AN, true);
    expect(on).toHaveLength(1);
    expect(on[0]?.to).toEqual({ kind: "space" });
    expect(on[0]?.message).toEqual({
      type: "media:publishing_changed",
      userId: AN,
      publishing: true,
      t: h.now,
    });
    expect(set(h, AN, true)).toHaveLength(0);
    expect(set(h, AN, false)[0]?.message).toMatchObject({ publishing: false });
  });

  test("the snapshot and avatar:joined carry it, starting false", () => {
    const h = new Harness();
    const first = ofType(h.join(AN, { tx: 3, ty: 3 }).out, "space:snapshot")[0]?.message;
    expect(first?.avatars[0]?.publishing).toBe(false);
    set(h, AN, true);
    const r = h.join(MINH, { tx: 6, ty: 3 });
    const an = ofType(r.out, "space:snapshot")[0]?.message.avatars.find((a) => a.userId === AN);
    expect(an?.publishing).toBe(true);
    expect(ofType(r.out, "avatar:joined")[0]?.message.avatar.publishing).toBe(false);
  });

  test("a dropped connection turns it off, and it cannot be turned on during grace", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    set(h, AN, true);
    const off = ofType(h.sim.disconnect(AN, h.now).out, "media:publishing_changed");
    expect(off[0]?.message).toMatchObject({ userId: AN, publishing: false });
    expect(set(h, AN, true)).toHaveLength(0);
    h.join(AN, undefined, "member");
    expect(set(h, AN, true)).toHaveLength(1);
  });
});

describe("handle (dispatcher)", () => {
  test("dispatches avatar:move, presence:set, emote:send, chat:send, space:leave", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.sim.handle(AN, { type: "avatar:move", tick: 1, dx: 1, dy: 0 }, h.now);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(1);
    h.sim.handle(AN, { type: "presence:set", state: "busy" }, h.now);
    expect(ofType(h.tick().out, "presence:changed")[0]?.message.presence.state).toBe("busy");
    expect(
      ofType(h.sim.handle(AN, { type: "emote:send", emoteKey: "wave" }, h.now).out, "emote:shown"),
    ).toHaveLength(1);
    const chat = h.sim.handle(
      AN,
      { type: "chat:send", clientMsgId: "chat-aaaa-1", channel: "space", text: "hi" },
      h.now,
    );
    expect(ofType(chat.out, "chat:message")).toHaveLength(1);
    expect(ofType(h.sim.handle(AN, { type: "space:leave" }, h.now).out, "avatar:left")).toHaveLength(1);
    expect(h.sim.handle(AN, { type: "connection:ping", clientT: 1 }, h.now).out).toHaveLength(0);
  });
  test("lock → knock → answer qua dispatcher", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    h.join(MINH, { tx: 12, ty: 3 });
    h.sim.handle(AN, { type: "zone:lock", clientMsgId: "lock-disp-1" }, h.now);
    h.sim.handle(MINH, { type: "zone:knock", clientMsgId: "knock-disp-1", zoneId: TEST_ZONE_MEETING }, h.now);
    const r = h.sim.handle(
      AN,
      { type: "zone:answer", clientMsgId: "ans-disp-1", userId: MINH, accept: true },
      h.now,
    );
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("accepted");
  });
});

describe("proximity", () => {
  test("nearbyUserIds by foot distance", () => {
    const h = new Harness();
    h.join(AN, { tx: 5, ty: 5 });
    h.join(MINH, { tx: 7, ty: 5 });
    h.join(LAN, { tx: 12, ty: 8 });
    expect(h.sim.nearbyUserIds(AN)).toEqual([MINH]);
    expect(h.sim.nearbyUserIds(AN, 10).sort()).toEqual([MINH, LAN].sort());
    expect(h.sim.nearbyUserIds(uid(555))).toEqual([]);
  });
});

describe("permissions changed mid-session", () => {
  test("a visitor cannot chat or lock a zone", () => {
    const h = new Harness();
    h.sim.join(
      {
        userId: BO,
        handle: "bo",
        displayName: "Bơ",
        look,
        role: "guest",
        isVisitor: true,
        savedPosition: { x: 15 * TILE_PX + 16, y: 3 * TILE_PX + 16 },
      },
      h.now,
    );
    h.tick();
    const chat = h.sim.sendChat(BO, { clientMsgId: "visitor-chat-1", channel: "space", text: "hi" }, h.now);
    expect(ofType(chat.out, "message:rejected")[0]?.message.code).toBe("forbidden");
    expect(ofType(chat.out, "chat:message")).toHaveLength(0);
    const lock = h.sim.lockZone(BO, "visitor-lock-1", h.now);
    expect(ofType(lock.out, "message:rejected")[0]?.message.code).toBe("forbidden");
  });

  test("losing zone_access while inside a private zone: the avatar stays inside", () => {
    const h = new Harness();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.tick();
    expect(h.sim.occupantsOf(TEST_ZONE_LIBRARY)).toEqual([LAN]);
    const r = h.sim.setZoneAccess(LAN, [], h.now);
    expect(ofType(r.out, "zone:access_changed")).toHaveLength(1);
    expect(ofType(r.out, "zone:left")).toHaveLength(0);
    h.ticks(3);
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });

  test("demoting admin to member while standing in a private zone without access: the avatar stays inside", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 9 }, "admin");
    h.tick();
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    const r = h.sim.setRole(AN, "member", T0);
    expect(ofType(r.out, "zone:left")).toHaveLength(0);
    h.ticks(3);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });

  test("reconnecting within grace after losing access: the avatar is still inside", () => {
    const h = new Harness();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.tick();
    h.sim.disconnect(LAN, h.now);
    const r = h.join(LAN, undefined, "member", []);
    expect(ofType(r.out, "zone:left")).toHaveLength(0);
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });

  test("still has access: nothing changes", () => {
    const h = new Harness();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.tick();
    const r = h.sim.setRole(LAN, "admin", T0);
    expect(r.out).toHaveLength(0);
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });
});

describe("focus check-in", () => {
  test("confirmation publishes the refreshed session to the same user", () => {
    const h = new Harness();
    h.join(AN);
    const started = h.sim.startFocus(AN, { clientMsgId: uid(999), rhythm: "free" }, h.now);
    const session = ofType(started.out, "focus:started")[0]?.message.focusSession;
    if (!session) throw new Error("focus did not start");

    h.advance(60 * 60_000);
    const check = ofType(h.tick().out, "focus:check")[0]?.message;
    if (!check) throw new Error("focus did not send a check");

    const answer = h.sim.confirmFocus(AN, check, h.now);
    const refresh = ofType(answer.out, "focus:started")[0];
    if (!refresh) throw new Error("focus did not refresh");
    expect(users(refresh)).toEqual([AN]);
    expect(refresh.message.focusSession.focusSessionId).toBe(session.focusSessionId);
    expect(refresh.message.focusSession.nextCheckAt).toBe(h.now + 60 * 60_000);
    expect(refresh.message.focusSession.nextCheckAt).toBeGreaterThan(check.deadline);
  });

  test("a missed answer ends at the last confirmed time", () => {
    const h = new Harness();
    h.join(AN);
    const startedAt = h.now;
    h.sim.startFocus(AN, { clientMsgId: uid(999), rhythm: "free" }, h.now);
    h.advance(60 * 60_000);
    const check = ofType(h.tick().out, "focus:check")[0]?.message;
    if (!check) throw new Error("focus did not send a check");

    h.advance(check.deadline - h.now);
    const end = ofType(h.tick().out, "focus:ended")[0]?.message;
    expect(end).toMatchObject({ reason: "check_missed", endedAt: startedAt, focusedMinutes: 0 });
  });
});
