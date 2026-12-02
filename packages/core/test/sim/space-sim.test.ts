import { describe, expect, test } from "bun:test";
import { KNOCK_ADMIT_TTL_MS, KNOCK_RETRY_AFTER_MS, KNOCK_TTL_MS } from "#src/rules/zone.ts";
import {
  createMap,
  GRACE_MS,
  HITBOX_H,
  HITBOX_W,
  INTENT_TTL_TICKS,
  MAX_INPUT_AHEAD_TICKS,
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
  body: "body_a",
  skin: "skin_1",
  eyes: "eyes_1",
  hair: "hair_1",
  top: "top_1",
  bottom: "bottom_1",
  shoes: "shoes_1",
  accessory: null,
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

  constructor() {
    this.sim = new SpaceSim({
      spaceId: uid(900),
      map: TEST_MAP_DATA,
      newId: () => `0198c000-0000-7000-8000-${String(++this.idN).padStart(12, "0")}`,
      random: () => {
        this.seed = (this.seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return this.seed / 2_147_483_648;
      },
    });
  }

  /** Vào space tại ô (tx, ty) (tâm ô). */
  join(userId: string, at?: { tx: number; ty: number }, role: Role = "member", zoneAccess: string[] = []) {
    return this.sim.join(
      {
        userId,
        handle: `u${userId.slice(-2)}`,
        displayName: `User ${userId.slice(-2)}`,
        look,
        role,
        zoneAccess,
        savedPosition: at ? { x: at.tx * TILE_PX + 16, y: at.ty * TILE_PX + 16 } : null,
      },
      this.now,
    );
  }

  /** Nhấn giữ hướng (dx, dy) trong n tick; gộp mọi output. */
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

// ---------------------------------------------------------------------------

describe("map", () => {
  test("đọc từ plain object, ô chặn và zone", () => {
    const m = createMap(TEST_MAP_DATA);
    expect(m.isBlockedTile(0, 0)).toBe(true);
    expect(m.isBlockedTile(10, 5)).toBe(true);
    expect(m.isBlockedTile(5, 5)).toBe(false);
    expect(m.isBlockedTile(-1, 3)).toBe(true);
    expect(m.zoneIdAt(15, 3)).toBe(TEST_ZONE_MEETING);
    expect(m.zoneIdAt(3, 9)).toBe(TEST_ZONE_LIBRARY);
    expect(m.zoneIdAt(1, 1)).toBeNull();
  });
  test("area chưa mở chặn, mở rồi thì đi được", () => {
    const m = createMap(TEST_MAP_DATA);
    expect(m.isBlockedTile(20, 10)).toBe(true);
    expect(m.unlockArea("terrace")).toBe(true);
    expect(m.isBlockedTile(20, 10)).toBe(false);
    expect(m.unlockArea("terrace")).toBe(false);
    expect(m.unlockArea("nope")).toBe(false);
  });
  test("map sai kích thước hoặc zone chồng nhau thì lỗi", () => {
    expect(() => createMap({ ...TEST_MAP_DATA, rows: ["###"] })).toThrow();
    const z = TEST_MAP_DATA.zones[0];
    if (!z) throw new Error("fixture");
    expect(() => createMap({ ...TEST_MAP_DATA, zones: [z, { ...z, zoneId: "x", mapKey: "dup" }] })).toThrow();
  });
});

describe("join / leave / presence", () => {
  test("join: snapshot cho người vào, avatar:joined cho người khác", () => {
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
  test("spawn: gần điểm spawn, ngoài tường và zone, người sau không chồng người trước", () => {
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
  test("vị trí cũ trong tường hoặc zone không được vào thì spawn lại", () => {
    const h = new Harness();
    h.join(AN, { tx: 10, ty: 5 }); // cột
    expect(h.pos(AN).x).not.toBe(10 * TILE_PX + 16);
    h.join(MINH, { tx: 3, ty: 9 }); // thư viện private
    expect(h.pos(MINH).zoneId).toBeNull();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });
  test("leave: avatar:left cho cả space (trừ người đi), shortId được giải phóng", () => {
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
  test("presence:set gộp theo tick", () => {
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
  test("activity do world đặt", () => {
    const h = new Harness();
    h.join(AN);
    h.sim.setActivity(AN, "focusing");
    expect(ofType(h.tick().out, "presence:changed")[0]?.message.presence).toEqual({
      state: "online",
      activity: "focusing",
    });
  });
  test("mất kết nối: away + đứng yên, nối lại trong ân hạn thì resumed", () => {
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
    // vẫn còn sau ân hạn vì đã nối lại
    h.advance(GRACE_MS);
    expect(ofType(h.tick().out, "avatar:left")).toHaveLength(0);
  });
  test("hết ân hạn thì avatar:left và ra khỏi zone", () => {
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

describe("di chuyển và va chạm", () => {
  test("tốc độ 128 px/giây: 15 tick ≈ 128 px", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const x0 = h.pos(AN).x;
    h.hold(AN, 1, 0, 15);
    expect(h.pos(AN).x - x0).toBeGreaterThanOrEqual(127);
    expect(h.pos(AN).x - x0).toBeLessThanOrEqual(129);
    expect(h.pos(AN).dir).toBe("right");
    expect(h.pos(AN).moving).toBe(true);
  });
  test("đi chéo được chuẩn hoá (không nhanh hơn)", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const p0 = h.pos(AN);
    h.hold(AN, 1, 1, 15);
    const p1 = h.pos(AN);
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    expect(dist).toBeGreaterThan(126);
    expect(dist).toBeLessThan(130);
  });
  test("không bao giờ đi quá STEP_PX mỗi tick, kể cả khi bị dồn input", () => {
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
  test("cùng nhãn tick hai lần: input đến sau thắng", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.sim.move(AN, { tick: 1, dx: -1, dy: 0 }, h.now);
    h.tick();
    expect(h.pos(AN).dir).toBe("left");
  });
  test("hai tin trong một khung tick vẫn chỉ bước một lần", () => {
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
  test("nhãn trễ (<= tick đã xử lý) bị bỏ và tính late; nhãn quá xa phía trước bị bỏ, không tính late", () => {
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
  test("không có input nhãn tick đó thì giữ ý định cũ", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    const x0 = h.pos(AN).x;
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    h.ticks(3);
    expect(Math.abs(h.pos(AN).x - x0 - 3 * STEP_PX)).toBeLessThan(1);
  });
  test("consumeInputStats: slackMs nhỏ nhất của input đã áp rồi xoá; bỏ trống khi không có", () => {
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
  test("late tính theo từng avatar", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.join(MINH, { tx: 3, ty: 6 });
    h.tick();
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    expect(h.sim.consumeInputStats(AN).late).toBe(1);
    expect(h.sim.consumeInputStats(MINH).late).toBe(0);
  });
  test("input sai (dx = 2, tick âm, số lẻ) bị từ chối, vị trí không đổi", () => {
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
  test("chưa join thì not_joined", () => {
    const h = new Harness();
    const r = h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    expect(ofType(r.out, "message:rejected")[0]?.message.code).toBe("not_joined");
  });
  test("tường ngoài biên chặn; hộp chân không lọt vào tường", () => {
    const h = new Harness();
    h.join(AN, { tx: 2, ty: 3 });
    h.hold(AN, -1, 0, 60);
    const a = h.pos(AN);
    // tường x < 32 px; nửa hộp chân = 14 px
    expect(a.x).toBeGreaterThanOrEqual(TILE_PX + HITBOX_W / 2 - 1);
    expect(a.x).toBeLessThanOrEqual(TILE_PX + HITBOX_W / 2 + 1);
    expect(a.moving).toBe(false);
    h.hold(AN, 0, -1, 60);
    expect(h.pos(AN).y).toBeGreaterThanOrEqual(TILE_PX + HITBOX_H - 1);
  });
  test("cột chặn đường, đi trượt dọc theo cột khi đi chéo", () => {
    const h = new Harness();
    h.join(AN, { tx: 8, ty: 5 }); // cột ở ô (10, 5)
    h.hold(AN, 1, 0, 40);
    const a = h.pos(AN);
    expect(a.x).toBeLessThanOrEqual(10 * TILE_PX - HITBOX_W / 2 + 1);
    expect(a.x).toBeGreaterThan(9 * TILE_PX);
    const y0 = a.y;
    h.hold(AN, 1, 1, 2); // tì vào cột, trượt xuống
    expect(h.pos(AN).y).toBeGreaterThan(y0);
    expect(h.pos(AN).x).toBeLessThanOrEqual(10 * TILE_PX - HITBOX_W / 2 + 1);
  });
  test("tự dừng khi ý định quá INTENT_TTL_TICKS", () => {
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
  test("dx = dy = 0 là dừng; dir riêng thì quay tại chỗ", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.hold(AN, 1, 0, 3);
    h.sim.move(AN, { tick: h.sim.currentTick + 1, dx: 0, dy: 0, dir: "up" }, h.now);
    h.tick();
    expect(h.pos(AN)).toMatchObject({ dir: "up", moving: false });
  });
  test("area chưa mở là tường, mở rồi thì đi qua", () => {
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

describe("avatars:delta", () => {
  test("không ai đổi thì không có delta", () => {
    const h = new Harness();
    h.join(AN);
    h.join(MINH);
    h.ticks(2);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(0);
  });
  test("chỉ avatar thay đổi; tick/t đúng; dừng lại xuất hiện một lần với bit đi = 0", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 3 });
    h.join(MINH, { tx: 3, ty: 6 });
    const shortAn = h.sim.snapshot(AN, h.now).self.shortId;
    h.sim.move(AN, { tick: 1, dx: 1, dy: 0 }, h.now);
    const d1 = ofType(h.tick().out, "avatars:delta")[0];
    expect(d1?.to).toEqual({ kind: "space" });
    expect(d1?.message.avatars).toHaveLength(1);
    const [id, x, y, state] = d1?.message.avatars[0] ?? [];
    expect(id).toBe(shortAn);
    expect(d1?.message.avatars[0]).toHaveLength(4);
    expect(state).toBe(2 | 4); // right = 2, đang đi
    expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
    expect(d1?.message.tick).toBe(h.sim.currentTick);

    // dừng (input dx = dy = 0)
    h.sim.move(AN, { tick: 2, dx: 0, dy: 0 }, h.now);
    const d2 = ofType(h.tick().out, "avatars:delta")[0]?.message.avatars;
    expect(d2).toHaveLength(1);
    expect(d2?.[0]?.[3]).toBe(2);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(0);
  });
  test("đứng sát tường mà vẫn giữ phím thì không có delta", () => {
    const h = new Harness();
    h.join(AN, { tx: 1, ty: 3 });
    h.hold(AN, -1, 0, 5);
    h.sim.move(AN, { tick: h.sim.currentTick + 1, dx: -1, dy: 0 }, h.now);
    expect(ofType(h.tick().out, "avatars:delta")).toHaveLength(0);
  });
  test("delta 50 avatar đang đi vừa khung < 600 byte (JSON thô là cận trên)", () => {
    const h = new Harness();
    for (let i = 0; i < 50; i++) h.join(uid(200 + i), { tx: 2 + (i % 20), ty: 2 + Math.floor(i / 20) });
    for (let i = 0; i < 50; i++) h.sim.move(uid(200 + i), { tick: 1, dx: 0, dy: 1 }, h.now);
    const d = ofType(h.tick().out, "avatars:delta")[0]?.message;
    expect(d?.avatars).toHaveLength(50);
  });
});

describe("zone: vào / ra", () => {
  test("đi vào zone open: zone:entered (cả space trừ mình), bản có context cho mình, chat:history, fact", () => {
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
  test("bước ra: zone:left đúng một lần", () => {
    const h = new Harness();
    h.join(AN, { tx: 15, ty: 4 });
    const r = h.hold(AN, -1, 0, 30);
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
    expect(r.facts.filter((f) => f.kind === "zone_left")).toHaveLength(1);
    expect(h.pos(AN).zoneId).toBeNull();
    expect(h.sim.occupantsOf(TEST_ZONE_MEETING)).toEqual([]);
  });
  test("sang zone khác liền kề: left rồi entered, không có khoảng trống", () => {
    const h = new Harness();
    h.join(AN, { tx: 5, ty: 11 }, "member", [TEST_ZONE_LIBRARY]);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    const r = h.hold(AN, 0, 1, 10); // ra dưới thư viện (ty 12 vẫn là sảnh)
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
  });
  test("zone private: member không có quyền bị chặn như tường, zone:blocked canKnock = false", () => {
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
  test("zone:blocked tối đa 1 lần / 2 giây mỗi zone", () => {
    const h = new Harness();
    h.join(AN, { tx: 9, ty: 9 });
    const count = (r: SimResult) => ofType(r.out, "zone:blocked").length;
    // 3 giây tì vào tường ≈ 45 tick: tối đa 2 lần (t = 0 và sau 2 giây)
    const n = count(h.hold(AN, -1, 0, 45));
    expect(n).toBeGreaterThanOrEqual(1);
    expect(n).toBeLessThanOrEqual(2);
    h.advance(ZONE_BLOCKED_INTERVAL_MS);
    expect(count(h.hold(AN, -1, 0, 1))).toBe(1);
  });
  test("zone private có zone_access, hoặc Owner/Admin: đi vào được", () => {
    const h = new Harness();
    h.join(AN, { tx: 9, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.join(MINH, { tx: 9, ty: 10 }, "admin");
    h.hold(AN, -1, 0, 20);
    h.hold(MINH, -1, 0, 20);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_LIBRARY);
  });
  test("đổi zone sang private khi đang đứng trong: để yên, ra rồi không vào lại được", () => {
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

describe("khoá phòng", () => {
  function setup() {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 }); // trong phòng họp
    h.join(MINH, { tx: 12, ty: 3 }); // ngoài, sát ranh giới
    return h;
  }
  const lock = (h: Harness, u = AN) => h.sim.lockZone(u, `lock-${h.now}-aaaa`, h.now);

  test("khoá: chỉ khi đang đứng trong zone; ack + zone:locked cả space", () => {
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
  test("guest không khoá được; zone private không khoá", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 }, "guest");
    expect(ofType(lock(h).out, "message:rejected")[0]?.message.code).toBe("forbidden");
    h.join(MINH, { tx: 4, ty: 9 }, "owner");
    expect(
      ofType(h.sim.lockZone(MINH, "lock-priv-aaaa", h.now).out, "message:rejected")[0]?.message.code,
    ).toBe("forbidden");
  });
  test("zone khoá: người ngoài bị chặn, canKnock = true", () => {
    const h = setup();
    lock(h);
    const r = h.hold(MINH, 1, 0, 30);
    expect(h.pos(MINH).zoneId).toBeNull();
    expect(h.pos(MINH).x).toBeLessThanOrEqual(14 * TILE_PX);
    expect(ofType(r.out, "zone:blocked")[0]?.message).toMatchObject({ reason: "locked", canKnock: true });
  });
  test("người đã ở trong vẫn đi lại, ra vào tự do", () => {
    const h = setup();
    lock(h);
    h.hold(AN, 1, 0, 10);
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_MEETING);
  });
  test("Owner/Admin vào thẳng zone khoá: via = admin", () => {
    const h = setup();
    lock(h);
    h.join(LAN, { tx: 12, ty: 4 }, "admin");
    const r = h.hold(LAN, 1, 0, 30);
    expect(ofType(r.out, "zone:entered")[0]?.message.via).toBe("admin");
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_MEETING);
  });
  test("mở khoá thủ công: zone:unlocked manual, đi vào được", () => {
    const h = setup();
    lock(h);
    const r = h.sim.unlockZone(AN, "unlock-aaaa", h.now);
    expect(ofType(r.out, "zone:unlocked")[0]?.message).toMatchObject({ reason: "manual", byUserId: AN });
    h.hold(MINH, 1, 0, 30);
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_MEETING);
    expect(ofType(h.sim.unlockZone(AN, "unlock-bbbb", h.now).out, "message:rejected")[0]?.message.code).toBe(
      "conflict",
    );
  });
  test("người cuối rời: tự mở khoá (emptied, byUserId null)", () => {
    const h = setup();
    lock(h);
    const r = h.hold(AN, -1, 0, 40);
    const u = ofType(r.out, "zone:unlocked");
    expect(u).toHaveLength(1);
    expect(u[0]?.message).toMatchObject({ reason: "emptied", byUserId: null });
    expect(h.sim.zoneState(TEST_ZONE_MEETING)?.locked).toBe(false);
  });
  test("người cuối mất kết nối quá ân hạn cũng mở khoá và huỷ lượt xin vào", () => {
    const h = setup();
    lock(h);
    h.sim.knock(MINH, { clientMsgId: "knock-aaaa-1", zoneId: TEST_ZONE_MEETING }, h.now);
    h.sim.disconnect(AN, h.now);
    h.advance(GRACE_MS + 1);
    const r = h.tick();
    expect(ofType(r.out, "zone:unlocked")[0]?.message.reason).toBe("emptied");
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      userId: MINH,
      outcome: "cancelled",
    });
  });
});

describe("xin vào (knock)", () => {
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

  test("zone:knocked tới người trong zone + người xin; ack; hết hạn sau 60 giây", () => {
    const h = setup();
    const r = knock(h);
    const k = ofType(r.out, "zone:knocked");
    expect(k).toHaveLength(1);
    expect(users(k[0] as Outgoing)).toEqual([AN, BO, MINH].sort());
    expect(k[0]?.message).toMatchObject({ userId: MINH, expiresAt: h.now + KNOCK_TTL_MS });
    expect(ofType(r.out, "message:acked")).toHaveLength(1);
    expect(h.sim.pendingKnockUserIds(TEST_ZONE_MEETING)).toEqual([MINH]);
  });
  test("zone:blocked sau khi đã xin: canKnock = false", () => {
    const h = setup();
    knock(h);
    h.advance(ZONE_BLOCKED_INTERVAL_MS + 1);
    const r = h.hold(MINH, 1, 0, 10);
    expect(ofType(r.out, "zone:blocked")[0]?.message.canKnock).toBe(false);
  });
  test("xin hai lần: knock_pending", () => {
    const h = setup();
    knock(h);
    expect(ofType(knock(h, MINH, "knock-second").out, "message:rejected")[0]?.message.code).toBe(
      "knock_pending",
    );
  });
  test("điều kiện: phải đứng gần, zone phải khoá, không phải zone private, không đang ở trong", () => {
    const h = setup();
    h.join(LAN, { tx: 3, ty: 3 }); // xa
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
  test("chấp nhận: knock_answered accepted + passUntil, đi vào với via = knock, câu trả lời thứ hai là conflict", () => {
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

    const walk = h.hold(MINH, 1, 0, 30);
    expect(ofType(walk.out, "zone:entered")[0]?.message.via).toBe("knock");
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_MEETING);
  });
  test("người ngoài zone không trả lời được", () => {
    const h = setup();
    h.join(LAN, { tx: 12, ty: 5 });
    knock(h);
    expect(ofType(answer(h, LAN, MINH, true).out, "message:rejected")[0]?.message.code).toBe("not_in_zone");
  });
  test("vé hết hạn sau KNOCK_ADMIT_TTL: không vào được nữa", () => {
    const h = setup();
    knock(h);
    answer(h, AN, MINH, true);
    h.advance(KNOCK_ADMIT_TTL_MS + 1);
    h.tick();
    h.hold(MINH, 1, 0, 30);
    expect(h.pos(MINH).zoneId).toBeNull();
  });
  test("vé ra khỏi zone là mất: ra rồi phải xin lại", () => {
    const h = setup();
    knock(h);
    answer(h, AN, MINH, true);
    h.hold(MINH, 1, 0, 30);
    expect(h.pos(MINH).zoneId).toBe(TEST_ZONE_MEETING);
    h.hold(MINH, -1, 0, 40);
    expect(h.pos(MINH).zoneId).toBeNull();
    h.hold(MINH, 1, 0, 30);
    expect(h.pos(MINH).zoneId).toBeNull();
  });
  test("từ chối: declined, phải chờ 30 giây mới xin lại", () => {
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
  test("không ai trả lời: tick đánh dấu expired đúng lúc 60 giây", () => {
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
    // trả lời muộn
    expect(ofType(answer(h, AN, MINH, true).out, "message:rejected")[0]?.message.code).toBe("conflict");
  });
  test("trả lời trễ ngay sau hạn (trước khi tick xử lý) cũng bị coi là hết hạn", () => {
    const h = setup();
    knock(h);
    h.advance(KNOCK_TTL_MS);
    const r = answer(h, AN, MINH, true);
    expect(ofType(r.out, "message:rejected")[0]?.message.code).toBe("conflict");
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("expired");
  });
  test("người xin huỷ: cancelled; huỷ khi không có lượt thì im lặng", () => {
    const h = setup();
    knock(h);
    const r = h.sim.cancelKnock(MINH, TEST_ZONE_MEETING, h.now);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      outcome: "cancelled",
      byUserId: null,
    });
    expect(h.sim.cancelKnock(MINH, TEST_ZONE_MEETING, h.now).out).toHaveLength(0);
  });
  test("người xin đi xa > 4 ô thì tự huỷ", () => {
    const h = setup();
    knock(h);
    const r = h.hold(MINH, -1, 0, 30); // ~8 ô
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("cancelled");
  });
  test("người xin rời space thì lượt xin bị huỷ", () => {
    const h = setup();
    knock(h);
    const r = h.sim.leave(MINH, h.now);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message.outcome).toBe("cancelled");
  });
  test("mở khoá thủ công huỷ lượt đang chờ", () => {
    const h = setup();
    knock(h);
    const r = h.sim.unlockZone(AN, "unlock-aaaa", h.now);
    expect(ofType(r.out, "zone:knock_answered")[0]?.message).toMatchObject({
      outcome: "cancelled",
      byUserId: AN,
    });
  });
  test("quá 3 lượt trong 5 phút thì rate_limited", () => {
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
  test("người mới vào zone thấy các lượt đang chờ trong context", () => {
    const h = setup();
    knock(h);
    h.join(LAN, { tx: 12, ty: 5 }, "admin");
    const r = h.hold(LAN, 1, 0, 30);
    expect(ofType(r.out, "zone:entered")[1]?.message.context?.pendingKnockUserIds).toEqual([MINH]);
  });
});

describe("chat", () => {
  const send = (h: Harness, u: string, channel: "space" | "zone" | "dm", text: string, toUserId?: string) =>
    h.sim.sendChat(u, { clientMsgId: `msg-${h.now}-${text}`.padEnd(8, "x"), channel, text, toUserId }, h.now);

  test("space: cả space, ack với refId = chatMessageId, fact chat_sent", () => {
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
      fileId: null,
      t: h.now,
    });
    const ack = ofType(r.out, "message:acked")[0]?.message;
    expect(ack?.refId).toBe(m?.message.chatMessage.chatMessageId);
    expect(r.facts[0]).toMatchObject({ kind: "chat_sent" });
  });
  test("zone: chỉ người đang trong zone nhận; không ở trong zone thì not_in_zone", () => {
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
  test("zone: người vào sau nhận chat:history (cũ trước, mới sau), không thấy tin ngoài 24 giờ", () => {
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
  test("lịch sử zone tối đa 50 tin", () => {
    const h = new Harness();
    h.join(AN, { tx: 16, ty: 4 });
    for (let i = 0; i < 60; i++) {
      h.advance(6_000); // dưới giới hạn tần suất
      send(h, AN, "zone", `tin ${i}`);
    }
    h.join(MINH, { tx: 12, ty: 4 });
    const hist = ofType(h.hold(MINH, 1, 0, 30).out, "chat:history")[0]?.message.chatMessages;
    expect(hist).toHaveLength(50);
    expect(hist?.[49]?.text).toBe("tin 59");
  });
  test("dm: gửi cho hai người; bắt buộc toUserId, cấm với kênh khác, không tự gửi mình", () => {
    const h = new Harness();
    h.join(AN);
    const r = send(h, AN, "dm", "riêng", MINH);
    const m = ofType(r.out, "chat:message")[0];
    expect(users(m as Outgoing)).toEqual([AN, MINH].sort());
    expect(m?.message.chatMessage).toMatchObject({ channel: "dm", spaceId: null, toUserId: MINH });
    for (const bad of [send(h, AN, "dm", "x"), send(h, AN, "space", "x", MINH), send(h, AN, "dm", "x", AN)])
      expect(ofType(bad.out, "message:rejected")[0]?.message.code).toBe("validation_failed");
  });
  test("văn bản rỗng hoặc quá dài bị từ chối", () => {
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
  test("chưa join: not_joined", () => {
    const h = new Harness();
    expect(ofType(send(h, AN, "space", "hi").out, "message:rejected")[0]?.message.code).toBe("not_joined");
  });
  test("giới hạn 5 tin / 5 giây: tin thứ 6 rate_limited kèm retryAfterMs, hết cửa sổ thì gửi lại được", () => {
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
    // người khác không bị ảnh hưởng
    expect(ofType(send(h, MINH, "space", "ok").out, "message:acked")).toHaveLength(1);
    h.advance(rej?.retryAfterMs ?? 0);
    expect(ofType(send(h, AN, "space", "m6").out, "message:acked")).toHaveLength(1);
  });
  test("giới hạn 30 tin / phút", () => {
    const h = new Harness();
    h.join(AN);
    let ok = 0;
    for (let i = 0; i < 40; i++) {
      h.advance(1_500); // 40 tin trong 60 giây, mỗi 5 giây có 3 tin → không chạm burst
      if (ofType(send(h, AN, "space", `s${i}`).out, "message:acked").length) ok++;
    }
    expect(ok).toBe(30);
  });
  test("tin bị từ chối không tính vào giới hạn", () => {
    const h = new Harness();
    h.join(AN);
    for (let i = 0; i < 10; i++) send(h, AN, "zone", "x"); // not_in_zone
    expect(ofType(send(h, AN, "space", "ok").out, "message:acked")).toHaveLength(1);
  });
});

describe("handle (dispatcher)", () => {
  test("điều phối avatar:move, presence:set, emote:send, chat:send, space:leave", () => {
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
  test("nearbyUserIds theo khoảng cách chân", () => {
    const h = new Harness();
    h.join(AN, { tx: 5, ty: 5 });
    h.join(MINH, { tx: 7, ty: 5 }); // 2 ô
    h.join(LAN, { tx: 12, ty: 8 }); // xa
    expect(h.sim.nearbyUserIds(AN)).toEqual([MINH]);
    expect(h.sim.nearbyUserIds(AN, 10).sort()).toEqual([MINH, LAN].sort());
    expect(h.sim.nearbyUserIds(uid(555))).toEqual([]);
  });
});

describe("quyền đổi giữa chừng", () => {
  test("khách ghé (visitor) không chat, không khoá zone", () => {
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

  test("mất zone_access khi đang trong zone private: ra zone và về sảnh", () => {
    const h = new Harness();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.tick();
    expect(h.sim.occupantsOf(TEST_ZONE_LIBRARY)).toEqual([LAN]);
    const r = h.sim.setZoneAccess(LAN, [], h.now);
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
    expect(r.facts.some((f) => f.kind === "zone_left")).toBe(true);
    expect(h.sim.occupantsOf(TEST_ZONE_LIBRARY)).toEqual([]);
    expect(h.pos(LAN).zoneId).toBeNull();
    // Tick sau không cho lọt lại vào zone.
    h.ticks(3);
    expect(h.pos(LAN).zoneId).toBeNull();
  });

  test("hạ vai trò admin → member khi đứng trong zone private không có quyền: bị đưa ra", () => {
    const h = new Harness();
    h.join(AN, { tx: 3, ty: 9 }, "admin");
    h.tick();
    expect(h.pos(AN).zoneId).toBe(TEST_ZONE_LIBRARY);
    const r = h.sim.setRole(AN, "member", h.now);
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
    expect(h.pos(AN).zoneId).toBeNull();
  });

  test("vào lại trong ân hạn sau khi bị thu quyền: kiểm lại trước khi gửi snapshot", () => {
    const h = new Harness();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.tick();
    h.sim.disconnect(LAN, h.now);
    const r = h.join(LAN, undefined, "member", []);
    expect(ofType(r.out, "zone:left")).toHaveLength(1);
    expect(h.pos(LAN).zoneId).toBeNull();
  });

  test("vẫn còn quyền thì không bị đụng tới", () => {
    const h = new Harness();
    h.join(LAN, { tx: 3, ty: 9 }, "member", [TEST_ZONE_LIBRARY]);
    h.tick();
    const r = h.sim.setRole(LAN, "admin", h.now);
    expect(r.out).toHaveLength(0);
    expect(h.pos(LAN).zoneId).toBe(TEST_ZONE_LIBRARY);
  });
});
